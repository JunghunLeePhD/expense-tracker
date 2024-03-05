FROM node:slim

WORKDIR /app

COPY app/ .

RUN npm install -g npm@latest && npm i -g

CMD ["npm", "run", "dev"]