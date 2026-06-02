const path = require('path');

module.exports = {
    apps: [
        {
            name: "ocr-gateway",
            script: path.join(__dirname, "server", "server.js"),
            cwd: path.join(__dirname, "server"),
            exec_mode: "fork", // STRICT FIX: Forces standard background process
            autorestart: true,
            watch: false,
            max_memory_restart: "2G",
            env: {
                NODE_ENV: "production",
            }
        },
        {
            name: "ocr-python-core",
            // STRICT FIX: Point PM2 directly to the Python interpreter
            script: path.join(__dirname, "ocr_engine", "venv", "bin", "python"),
            // Pass the uvicorn command as string arguments to Python
            args: "-m uvicorn main:app --host 127.0.0.1 --port 8000 --log-level warning",
            cwd: path.join(__dirname, "ocr_engine"),
            exec_mode: "fork", // STRICT FIX: Forces standard background process
            autorestart: true,
            watch: false
        }
    ]
};