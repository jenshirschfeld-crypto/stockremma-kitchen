FROM python:3.12-alpine
WORKDIR /app
COPY calculator.js math.js server.py kitchen.py sessions.js index.html style.css app.js schema.json ./
CMD ["python", "-u", "server.py"]
