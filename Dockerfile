# Node 22 + Python (Playwright + BeautifulSoup) untuk opsi scraping gratis
FROM node:22-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-pip && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY scrapers/requirements.txt scrapers/requirements.txt
RUN pip3 install --break-system-packages --no-cache-dir -r scrapers/requirements.txt \
 && python3 -m playwright install --with-deps chromium
RUN npx playwright install --with-deps chromium
COPY . .
ENV PORT=3000 PYTHON_BIN=python3
EXPOSE 3000
CMD ["node", "server/index.js"]
