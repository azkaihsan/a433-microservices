// Memuat variabel dari berkas .env (jika ada) ke dalam process.env; di dalam container, ENV di-inject lewat `docker run -e` sehingga .env tidak dibutuhkan.
require('dotenv').config()

// Mengimpor framework web Express; di shipping-service hanya dipakai untuk listener port sederhana (bukan API utama).
const express = require("express");
// Membuat instance aplikasi Express untuk menjalankan listener port.
const app = express();
// Catatan: dependency body-parser tidak diimpor di sini karena service ini tidak menerima HTTP request ber-body; import lama yang tidak terpakai sudah dihapus.

// Mengimpor library amqplib, client AMQP (RabbitMQ) untuk Node.js.
const amqp = require("amqplib");
// Membaca URL koneksi RabbitMQ dari ENV AMQP_URL; wajib di-inject saat runtime (contoh: amqp://<user>:<pass>@<rabbitmq-host>:5672).
const amqpServer = process.env.AMQP_URL;
// Membaca nama queue dari ENV QUEUE_NAME agar sama persis dengan yang dipakai order-service; default "order" sesuai kontrak antar service.
const queue = process.env.QUEUE_NAME || "order";
// Membaca port HTTP dari ENV PORT; default 3001 agar konsisten dengan .env lokal dan komentar EXPOSE di Dockerfile.
const port = process.env.PORT || 3001;

// Variabel global untuk menampung channel dan connection AMQP yang sedang aktif.
var channel, connection;

// Validasi awal: jika AMQP_URL tidak diset, hentikan proses dengan pesan jelas agar kesalahan konfigurasi langsung terlihat di log container.
if (!amqpServer) {
    // Menampilkan pesan error konfigurasi yang eksplisit.
    console.error("ENV AMQP_URL is required, e.g. amqp://<user>:<pass>@<rabbitmq-host>:5672");
    // Keluar dengan kode != 0 agar container langsung berstatus failed dan mudah dideteksi orchestrator.
    process.exit(1);
}

// Memanggil fungsi koneksi ke RabbitMQ saat startup; berisi retry loop sehingga aman dijalankan meski broker belum siap.
connectToQueue();

// Mendeklarasikan fungsi koneksi RabbitMQ yang sekaligus mendaftarkan consumer queue.
async function connectToQueue() {
    // Mengulang terus selama channel AMQP belum berhasil dibuat.
    while (!channel) {
        try {
            // Membuka koneksi AMQP ke URL yang dibaca dari ENV AMQP_URL.
            connection = await amqp.connect(amqpServer);
            // Membuat channel AMQP di atas koneksi tersebut (channel = sesi logika untuk publish/consume).
            channel = await connection.createChannel();
            // Memastikan queue tujuan sudah ada (assert idempotent) dan namanya sama dengan order-service.
            await channel.assertQueue(queue);
            // Menandai bahwa koneksi ke queue berhasil dibuat.
            console.log("Connected to the queue!")
            // Mendaftarkan consumer yang akan dipanggil setiap ada pesan baru di queue.
            channel.consume(queue, data => {
                // Mengubah isi pesan (Buffer) menjadi string JSON yang bisa dibaca untuk dicetak ke console.
                console.log(`Order received: ${Buffer.from(data.content).toString()}`);
                // Menampilkan pesan bisnis bahwa order akan segera diproses pengiriman.
                console.log("** Will be shipped soon! **\n")
                // Mengirim acknowledgement ke broker agar pesan dihapus dari queue dan tidak dikirim ulang.
                channel.ack(data);
            });
        } catch (ex) {
            // Menampilkan error ringkas (hanya pesan) agar log container tetap mudah dibaca saat retry.
            console.error("RabbitMQ not ready, retrying in 3 seconds:", ex.message);
            // Menunda 3 detik sebelum mencoba reconnect agar tidak spam broker.
            await new Promise(resolve => setTimeout(resolve, 3000));
        }
    }
}

// Mendaftarkan graceful shutdown untuk SIGINT dan SIGTERM (SIGTERM adalah sinyal stop default Docker/Kubernetes).
for (const signal of ['SIGINT', 'SIGTERM']) {
    // Mendaftarkan handler sekali untuk tiap sinyal agar koneksi AMQP ditutup dengan rapi.
    process.once(signal, async () => {
        // Menampilkan log bahwa proses menerima sinyal stop.
        console.log(`got ${signal}, closing connection`);
        try {
            // Menutup channel AMQP terlebih dahulu.
            await channel.close();
            // Kemudian menutup koneksi AMQP ke broker.
            await connection.close();
        } catch (ex) {
            // Menampilkan error penutupan koneksi jika ada (mis. broker sudah mati lebih dulu).
            console.error("Error while closing AMQP connection:", ex.message);
        }
        // Keluar dengan kode 0 menandakan shutdown normal.
        process.exit(0);
    });
}

// Menjalankan listener port pada semua interface (0.0.0.0) sebagai indikator proses hidup; port ini opsional karena service utamanya consumer queue.
app.listen(port, "0.0.0.0", () => {
    // Menampilkan port aktif ketika listener siap.
    console.log(`Server running at ${port}`);
});
