FROM node:20-alpine

# Install dependencies for Kraken CLI
RUN apk add --no-cache curl bash

# Install Kraken CLI
RUN curl -L https://github.com/krakenfx/kraken-cli/releases/latest/download/kraken-linux-amd64 \
    -o /usr/local/bin/kraken && \
    chmod +x /usr/local/bin/kraken

# Set working directory
WORKDIR /app

# Copy package files and install Node dependencies
COPY package*.json ./
RUN npm install --production

# Copy project files
COPY . .

# Expose dashboard port
EXPOSE 3000

# Start the trading bot
CMD ["node", "index.js"]
