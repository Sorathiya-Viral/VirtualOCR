#!/bin/bash
# ==========================================================
# VirtualOCR v3.0.0 Enterprise - Automated Command Center
# ==========================================================

# Strict execution parameters
set -u

# --- Nord Theme Color Palette ---
NORD_CYAN='\e[38;2;136;192;208m'
NORD_GREEN='\e[38;2;163;190;140m'
NORD_RED='\e[38;2;191;97;106m'
NORD_YELLOW='\e[38;2;235;203;139m'
NORD_WHITE='\e[38;2;216;222;233m'
NC='\e[0m' # No Color

# --- Variables ---
APP_URL="http://127.0.0.1:5000"
TEMP_DIR="/tmp"

# --- Core Functions ---
show_header() {
    clear
    local current_time=$(date "+%I:%M %p")
    echo -e "${NORD_CYAN}====================================================${NC}"
    echo -e "${NORD_CYAN}  Virtual${NORD_RED}OCR${NORD_CYAN} Enterprise Command Center ${NORD_WHITE}[${current_time}]${NC}"
    echo -e "${NORD_CYAN}====================================================${NC}"
    echo ""
}

start_app() {
    echo -e "${NORD_YELLOW}>> Booting VirtualOCR Engines...${NC}"
    pm2 start ecosystem.config.js > /dev/null 2>&1
    pm2 save > /dev/null 2>&1
    echo -e "${NORD_GREEN}✔ Suite successfully started in background.${NC}"
    echo -e "${NORD_WHITE}>> Access Gateway: ${NORD_CYAN}${APP_URL}${NC}"
    echo ""
}

stop_app() {
    echo -e "${NORD_YELLOW}>> Terminating background engines...${NC}"
    pm2 stop ecosystem.config.js > /dev/null 2>&1
    echo -e "${NORD_RED}✔ All VirtualOCR processes stopped.${NC}"
    echo ""
}

clear_cache() {
    echo -e "${NORD_YELLOW}>> Flushing application caches and logs...${NC}"
    # 1. Clear PM2 memory and logs
    pm2 flush > /dev/null 2>&1
    # 2. Force wipe any orphaned OpenCV matrix buffers in the OS temp directory
    find $TEMP_DIR -name "ocr_proc_*" -type f -delete
    echo -e "${NORD_GREEN}✔ System cache cleared. Logs flushed.${NC}"
    echo ""
}

status_app() {
    echo -e "${NORD_CYAN}>> Live System Status:${NC}"
    pm2 list
    echo -e "${NORD_WHITE}>> Access Gateway: ${NORD_CYAN}${APP_URL}${NC}"
    echo ""
}

monitor_app() {
    # PM2 monit natively launches a curses-based dashboard and uses 'q' to exit
    echo -e "${NORD_YELLOW}>> Launching Live Monitor... (Press 'q' to exit back to menu)${NC}"
    sleep 1
    pm2 monit
}

# --- Main Interactive Loop ---
while true; do
    show_header
    echo -e "${NORD_WHITE}Please select an operation:${NC}"
    echo -e "  ${NORD_GREEN}1)${NC} Start Web App"
    echo -e "  ${NORD_RED}2)${NC} Stop Web App"
    echo -e "  ${NORD_YELLOW}3)${NC} Clear System Cache & Logs"
    echo -e "  ${NORD_CYAN}4)${NC} Check Status"
    echo -e "  ${NORD_WHITE}5)${NC} Monitor Mode (Live Feed)"
    echo -e "  ${NORD_WHITE}0)${NC} Exit Command Center"
    echo ""
    
    read -p "Enter choice [0-5]: " choice
    
    echo ""
    case $choice in
        1) start_app ;;
        2) stop_app ;;
        3) clear_cache ;;
        4) status_app ;;
        5) monitor_app ;;
        0) 
            echo -e "${NORD_CYAN}Exiting Command Center. Goodbye!${NC}"
            exit 0 
            ;;
        *) 
            echo -e "${NORD_RED}✖ Invalid selection. Please try again.${NC}" 
            ;;
    esac
    
    # Pause before re-drawing the menu (except if jumping into monitor mode)
    if [[ "$choice" != "5" && "$choice" != "0" ]]; then
        read -p "Press [Enter] to return to menu..."
    fi
done