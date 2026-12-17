#!/bin/bash
# Menentukan interpreter Bash agar sistem mengeksekusi berkas ini sebagai shell script.

# Menghentikan eksekusi script secara otomatis jika ada perintah yang gagal (exit status bukan 0),
# sehingga tahapan build, login, dan push terjamin berjalan secara berurutan tanpa melompati proses yang error.
set -e

# Membuat (build) Docker image untuk layanan frontend Karsa Jobs UI
# - docker build                   : Perintah Docker untuk membangun image dari berkas Dockerfile.
# - -t                             : Flag untuk memberikan nama dan versi pada image yang dibangun.
# - azkaihsan/karsajobs-ui:latest  : Nama repository dan tag image dengan format <username-docker>/<nama-image>:<tag>.
# - .                              : Build context yang merujuk pada direktori saat ini tempat Dockerfile berada.
docker build -t azkaihsan/karsajobs-ui:latest .

# Melakukan autentikasi (login) ke Docker Hub
# - docker login                   : Perintah untuk masuk ke container registry Docker Hub agar memiliki hak unggah.
# - -u azkaihsan                   : Menentukan username akun Docker Hub (terminal akan meminta password atau Personal Access Token).
docker login -u azkaihsan

# Mengunggah (push) Docker image frontend ke Docker Hub
# - docker push                    : Perintah untuk mengirim image dari mesin lokal ke registry Docker Hub.
# - azkaihsan/karsajobs-ui:latest  : Identitas image lokal beserta tag yang akan diunggah ke Docker Hub.
docker push azkaihsan/karsajobs-ui:latest