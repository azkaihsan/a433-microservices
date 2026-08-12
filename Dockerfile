# Dockerfile
# Menggunakan base image Node.js versi 14.
FROM node:14
# Working directory untuk container adalah /app.
WORKDIR /app
# Salin seluruh source code ke working directory di container.
COPY . .
# Menentukan agar aplikasi berjalan dalam production mode dan menggunakan container bernama item-dbsebagai database host.
ENV NODE_ENV=production DB_HOST=item-db
# Instal dependencies untuk production dan kemudian build aplikasi. 
RUN npm install --production --unsafe-perm && npm run build
# Ekspos bahwa port yang digunakan oleh aplikasi adalah 8080.
EXPOSE 8080
# Perintah menjalankan server
CMD ["npm", "start"]