#!/bin/bash
# ==========================================
# VirtualOCR: Local Enterprise Launcher
# ==========================================
# Security Context: This script should be executed as a non-root user.
# Background processes are bound strictly to the local loopback (127.0.0.1)
# ensuring external traffic MUST route through the Node.js API Gateway firewall.

GREEN='\033[0;32m'
CYAN='\033[0;36m'
NC='\033[0m'

echo -e "${CYAN}[V-OCR] Booting Secured Enterprise Environment...${NC}"

# This 'trap' ensures that when you press Ctrl+C, all background servers are killed safely.
trap 'echo -e "\n${GREEN}[V-OCR] Safely terminating all instances...${NC}"; kill 0' SIGINT

# 1. Start Python OCR Engine (Isolated Backend)
echo -e "${CYAN}[1/3] Starting Python Core Engine (Port 8000)...${NC}"
cd /var/www/html/VirtualOCR/ocr_engine
./venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000 --log-level warning &

# 2. Start Node Orchestrator (API Gateway)
echo -e "${CYAN}[2/3] Starting Node Middleware Firewall (Port 5000)...${NC}"
cd /var/www/html/VirtualOCR/server
node server.js &

# 3. Start React Frontend
echo -e "${CYAN}[3/3] Starting React UI Server...${NC}"
cd /var/www/html/VirtualOCR/client
npm start &

# Keep the script running to hold the processes open
wait