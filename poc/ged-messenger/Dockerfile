FROM node:24-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY serve.js ./
CMD ["node", "serve.js"]
