FROM node:slim

WORKDIR /app

COPY app/ .

RUN npm install -g npm@latest && npm install -g

# CMD ["npm", "run", "dev"]