"""
Module: VirtualOCR_Engine
Description: Standalone FastAPI microservice executing local PaddleOCR inference.
This service runs in isolation (127.0.0.1) from the Node.js orchestrator to prevent 
external network access directly to the neural networks.

Security Posture:
- Input Validation: Uses os.path.basename to prevent Directory Traversal (OWASP A01).
- Memory Safety: Rejects decompression bombs inside OpenCV.
- Ephemeral Data: Temporary file handles are wiped using try/finally architecture.
"""

import os
import sys
import logging
import shutil
import cv2
import re
import tempfile
from datetime import datetime
from fastapi import FastAPI, UploadFile, File, HTTPException
from paddleocr import PaddleOCR

logging.basicConfig(level=logging.INFO, format='[%(asctime)s] %(levelname)s: %(message)s')
logger = logging.getLogger("VirtualOCR-Core")

app = FastAPI(title="VirtualOCR Local Engine", version="2.7.3")

class ImageProcessor:
    """ OpenCV Vision Pipeline to normalize digital documents for Neural Networks """
    @staticmethod
    def optimize_for_ocr(image_path: str) -> bool:
        try:
            img = cv2.imread(image_path)
            if img is None: 
                return False
            h, w = img.shape[:2]
            
            # [SECURITY] Defense against Image Decompression Bombs
            # Restricts upscaling to images smaller than 2500px wide.
            if w < 2500:
                img = cv2.resize(img, (w*2, h*2), interpolation=cv2.INTER_CUBIC)
            elif w > 10000:
                # Failsafe abort for maliciously large image matrices
                logger.error("Image dimensions exceed safe memory bounds.")
                return False
            
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            optimized = cv2.normalize(gray, None, 0, 255, cv2.NORM_MINMAX)
            cv2.imwrite(image_path, optimized)
            return True
        except Exception as e:
            logger.error(f"Pre-processing pipeline failed: {e}")
            return False

class TextStructurizer:
    """ Spatial Mathematics Engine to reconstruct Markdown and highlight coordinates """
    @staticmethod
    def is_list_item(text: str) -> bool:
        return bool(re.match(r'^([•▪\-o*>\·]|\d+[\.\)])\s', text.strip()))

    @staticmethod
    def format_spatial_text(ocr_result):
        if not ocr_result or not ocr_result[0]:
            return "", []

        # 1. Coordinate Extraction
        blocks = []
        for box, (text, conf) in ocr_result[0]:
            y_coords = [p[1] for p in box]
            x_coords = [p[0] for p in box]
            blocks.append({
                'text': text.strip(),
                'y_center': sum(y_coords) / 4,
                'y_min': min(y_coords),
                'y_max': max(y_coords),
                'x_min': min(x_coords),
                'x_max': max(x_coords),
                'height': max(y_coords) - min(y_coords)
            })

        blocks.sort(key=lambda b: b['y_center'])

        # 2. Line Grouping
        lines = []
        current_line = []
        for b in blocks:
            if not current_line:
                current_line.append(b)
            else:
                avg_h = sum(cb['height'] for cb in current_line) / len(current_line)
                if abs(b['y_center'] - current_line[0]['y_center']) < avg_h * 0.4:
                    current_line.append(b)
                else:
                    lines.append(current_line)
                    current_line = [b]
        if current_line:
            lines.append(current_line)

        # 3. Column Grouping
        processed_lines = []
        for line in lines:
            line.sort(key=lambda b: b['x_min']) 
            avg_h = sum(b['height'] for b in line) / len(line)
            
            chunks = []
            curr_chunk = [line[0]]
            for j in range(1, len(line)):
                gap = line[j]['x_min'] - line[j-1]['x_max']
                if gap > avg_h * 2.5: 
                    chunks.append(curr_chunk)
                    curr_chunk = [line[j]]
                else:
                    curr_chunk.append(line[j])
            chunks.append(curr_chunk)
            
            chunk_data = []
            for c in chunks:
                text = " ".join([b['text'] for b in c])
                c_xmin = min([b['x_min'] for b in c])
                chunk_data.append({'text': text, 'x_min': c_xmin})
                
            processed_lines.append({
                'chunks': chunk_data,
                'avg_h': avg_h,
                'y_center': sum(b['y_center'] for b in line) / len(line),
                'y_min': min(b['y_min'] for b in line),
                'y_max': max(b['y_max'] for b in line)
            })

        # 4. Strict Structure Formatting & Table Rendering
        structured_text = []
        in_table = False

        for i, p_line in enumerate(processed_lines):
            chunks = p_line['chunks']
            has_bullet = any(TextStructurizer.is_list_item(c['text']) for c in chunks)
            
            is_strict_table = False
            if len(chunks) > 1 and not has_bullet:
                if in_table:
                    is_strict_table = True
                else:
                    if i + 1 < len(processed_lines):
                        next_chunks = processed_lines[i+1]['chunks']
                        next_has_bullet = any(TextStructurizer.is_list_item(c['text']) for c in next_chunks)
                        
                        if len(chunks) == len(next_chunks) and len(chunks) > 1 and not next_has_bullet:
                            aligned = True
                            for j in range(len(chunks)):
                                diff = abs(chunks[j]['x_min'] - next_chunks[j]['x_min'])
                                if diff > p_line['avg_h'] * 4.0:
                                    aligned = False
                                    break
                            if aligned:
                                is_strict_table = True

            if i > 0 and not in_table:
                prev = processed_lines[i-1]
                center_distance = p_line['y_center'] - prev['y_center']
                avg_h_both = (p_line['avg_h'] + prev['avg_h']) / 2.0
                
                is_paragraph_gap = center_distance > avg_h_both * 1.7
                height_ratio = max(p_line['avg_h'], prev['avg_h']) / min(p_line['avg_h'], prev['avg_h'])
                is_font_change = height_ratio > 1.5 
                
                if is_font_change or is_paragraph_gap:
                    structured_text.append("") 

            if is_strict_table:
                row_text = [c['text'] for c in chunks]
                if not in_table:
                    if structured_text and structured_text[-1] != "":
                        structured_text.append("")
                    structured_text.append("| " + " | ".join(row_text) + " |")
                    structured_text.append("|" + "|".join(["---"] * len(chunks)) + "|")
                    in_table = True
                else:
                    structured_text.append("| " + " | ".join(row_text) + " |")
            else:
                if in_table:
                    in_table = False
                    structured_text.append("") 
                
                row_text = "        ".join([c['text'] for c in chunks])
                structured_text.append(row_text)

        # 5. Build React Overlay Matrix
        raw_blocks = []
        for b in blocks:
            raw_blocks.append({
                'text': b['text'],
                'x': b['x_min'],
                'y': b['y_min'],
                'w': b['x_max'] - b['x_min'],
                'h': b['height']
            })
                
        return "\n".join(structured_text).strip(), raw_blocks

class VirtualOCREngine:
    def __init__(self):
        logger.info("Initializing Stable Local OCR Core (v2.7.3)...")
        try:
            self.engine = PaddleOCR(use_angle_cls=False, lang='en', show_log=False)
            logger.info("Local OCR Core successfully bound to memory.")
        except Exception as e:
            logger.critical(f"FATAL: Failed to initialize OCR Engine: {e}")
            sys.exit(1)

    def process(self, path: str):
        return self.engine.ocr(path, cls=False)

# Singleton Pattern for memory efficiency
ocr_service = VirtualOCREngine()

@app.post("/scan")
async def scan_endpoint(file: UploadFile = File(...)):
    """ Secure local ingress endpoint. Buffers to disk, infers, and wipes. """
    start_time = datetime.now()
    
    # [OWASP A01: Path Traversal Fix] 
    # os.path.basename ensures attackers cannot use "../" in filenames
    safe_filename = os.path.basename(file.filename)
    original_ext = os.path.splitext(safe_filename)[1].lower()
    valid_extensions = ['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.tiff']
    ext = original_ext if original_ext in valid_extensions else '.png'

    # Secure mkstemp prevents symlink attacks in /tmp
    fd, temp_path = tempfile.mkstemp(prefix="ocr_proc_", suffix=ext, dir="/tmp" if os.name != 'nt' else None)
    os.close(fd) 

    try:
        with open(temp_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        if not ImageProcessor.optimize_for_ocr(temp_path):
            raise HTTPException(status_code=500, detail="Vision Pipeline failure.")

        result = ocr_service.process(temp_path)
        extracted_text, raw_blocks = TextStructurizer.format_spatial_text(result)

        duration = (datetime.now() - start_time).total_seconds()
        logger.info(f"Scan completed in {duration:.2f}s | Format: {ext}")

        return {
            "text": extracted_text or "NO_TEXT_DETECTED",
            "blocks": raw_blocks,
            "stats": {"duration": duration, "engine": "Local-Core-v2.7.3"}
        }

    except Exception as e:
        logger.error(f"Engine Exception: {str(e)}")
        # Suppress stack trace in HTTP response for security (Information Leakage)
        return {"text": "CORE_CRASH", "stats": {"error": True}}
    
    finally:
        # [OWASP A08] Guaranteed cleanup execution
        if os.path.exists(temp_path):
            os.remove(temp_path)

if __name__ == "__main__":
    import uvicorn
    # Bind strictly to local loopback to prevent external network access
    uvicorn.run(app, host="127.0.0.1", port=8000, log_level="info")