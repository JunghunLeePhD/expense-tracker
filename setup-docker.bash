#!/bin/bash
NAME="expense-tracker"
PORT=8193
APP_PATH="/app"

## 1. stop old container
docker stop $NAME

## 2. remove old container and images
docker rm $NAME && docker rmi $NAME

## 3. build new image
docker build -t $NAME .

## 4. run container
docker run -itd --name $NAME -p $PORT:8000 -v "$(pwd)/app":$APP_PATH $NAME
# docker exec -it $NAME npm install 
# docker exec -itd $NAME npm run dev 

echo "CONTAINER IS RUNNING AS $NAME ON $PORT"