FROM node:slim

WORKDIR /app

COPY app/ .

RUN npm install -g npm@latest && npm -g install

CMD ["npm", "run", "dev"]