# Base image Node.js LTS versi 20 varian Alpine (ringan, ~50MB) yang sudah cukup untuk dependency pure-JS (express, amqplib, dotenv).
FROM node:20-alpine

# Menetapkan direktori kerja di dalam image agar semua instruksi berikutnya (COPY/RUN/CMD) berjalan relatif ke path ini.
WORKDIR /usr/src/app

# Menandai mode production agar Node.js/npm mengoptimalkan perilaku runtime (mis. tidak memasang package dev).
ENV NODE_ENV=production

# Menyalin manifest dependency terlebih dahulu (package.json + package-lock.json) agar layer `npm ci` ter-cache meski source code berubah.
COPY package*.json ./

# Menginstal dependency persis sesuai lockfile tanpa menulis ulang package-lock, hanya dependency produksi (--omit=dev), lalu membersihkan cache npm agar image ramping.
RUN npm ci --omit=dev && npm cache clean --force

# Menyalin source code aplikasi (index.js) ke direktori kerja; layer ini baru invalid ketika kode berubah.
COPY index.js ./

# ENV runtime dengan nilai default AMAN: port listener dan nama queue; keduanya masih bisa dioverride dengan `docker run -e`.
ENV PORT=3001
# Nama queue default "order" harus sama dengan yang dipakai order-service sebagai producer.
ENV QUEUE_NAME=order
# PENTING: AMQP_URL sengaja TIDAK diberi default di sini; wajib di-inject saat runtime, contoh:
#   docker run -e AMQP_URL="amqp://<user>:<pass>@<rabbitmq-host>:5672" <DOCKERHUB_USERNAME>/ecommerce-shipping-service:<tag>
# Aplikasi akan sengaja exit(1) jika ENV ini kosong agar salah konfigurasi terdeteksi cepat.

# Berpindah ke user non-root bawaan image node alpine untuk memperkecil blast radius keamanan di runtime.
USER node

# Menerbitkan (mendokumentasikan) port listener 3001; service ini utamanya consumer queue, port hanya indikator proses hidup.
EXPOSE 3001

# Perintah startup container: menjalankan entry point aplikasi dengan `node` langsung (tanpa nodemon yang hanya untuk development).
CMD ["node", "index.js"]
