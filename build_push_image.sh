#!/bin/bash
set -e

DOCKERHUB_USERNAME="azkaihsan"
IMAGE_NAME="item-app"
TAG="v1"

# Build Docker image dari Dockerfile
docker build -t $IMAGE_NAME:$TAG .

# Melihat daftar image di lokal
docker images

# Mengubah nama (tag) image agar sesuai format Docker Hub
docker tag $IMAGE_NAME:$TAG $DOCKERHUB_USERNAME/$IMAGE_NAME:$TAG

# Login ke Docker Hub via terminal
docker login

# Mengunggah (push) image ke Docker Hub
docker push $DOCKERHUB_USERNAME/$IMAGE_NAME:$TAG