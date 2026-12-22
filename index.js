// Memuat variabel dari berkas .env (jika ada) ke dalam process.env; di dalam container, ENV di-inject lewat `docker run -e` sehingga .env tidak dibutuhkan.
require('dotenv').config()

// Mengimpor framework web Express yang dipakai untuk membangun HTTP API order-service.
const express = require("express");
// Membuat instance aplikasi Express yang akan menangani routing HTTP request.
const app = express();

// Mengimpor middleware body-parser untuk mengurai (parse) body request berformat JSON.
const bp = require("body-parser");
// Meregistrasi middleware JSON sehingga req.body berisi objek hasil parsing payload JSON dari client.
app.use(bp.json());

// Mengimpor library amqplib, client AMQP (RabbitMQ) untuk Node.js.
const amqp = require("amqplib");
// Membaca URL koneksi RabbitMQ dari ENV AMQP_URL; wajib di-inject saat runtime (contoh: amqp://<user>:<pass>@<rabbitmq-host>:5672).
const amqpServer = process.env.AMQP_URL;
// Membaca nama queue dari ENV QUEUE_NAME agar tidak hardcode di kode; default "order" sesuai kontrak dengan shipping-service.
const queue = process.env.QUEUE_NAME || "order";
// Membaca port HTTP dari ENV PORT; default 3000 agar konsisten dengan .env lokal dan instruksi EXPOSE di Dockerfile.
const port = process.env.PORT || 3000;

// Variabel global untuk menampung channel dan connection AMQP yang sedang aktif.
var channel, connection;

// Validasi awal: jika AMQP_URL tidak diset, hentikan proses dengan pesan jelas agar kesalahan konfigurasi langsung terlihat di log container.
if (!amqpServer) {
    // Menampilkan pesan error konfigurasi yang eksplisit (bukan stack trace misterius).
    console.error("ENV AMQP_URL is required, e.g. amqp://<user>:<pass>@<rabbitmq-host>:5672");
    // Keluar dengan kode != 0 agar container langsung berstatus failed dan mudah dideteksi orchestrator.
    process.exit(1);
}

// Memanggil fungsi koneksi ke RabbitMQ saat startup; sengaja tidak di-await agar HTTP server bisa jalan lebih dulu.
connectToQueue();

// Mendeklarasikan fungsi koneksi RabbitMQ dengan retry loop agar container tidak crash ketika broker belum siap (mis. saat docker-compose pertama kali start).
async function connectToQueue() {
    // Mengulang terus selama channel AMQP belum berhasil dibuat.
    while (!channel) {
        try {
            // Membuka koneksi AMQP ke URL yang dibaca dari ENV AMQP_URL.
            connection = await amqp.connect(amqpServer);
            // Membuat channel AMQP di atas koneksi tersebut (channel = sesi logika untuk publish/consume).
            channel = await connection.createChannel();
            // Memastikan queue tujuan sudah ada (assert bersifat idempotent: dibuat jika belum ada).
            await channel.assertQueue(queue);
            // Menandai bahwa koneksi ke queue berhasil dibuat.
            console.log("Connected to the queue!")
        } catch (ex) {
            // Menampilkan error ringkas (hanya pesan) agar log container tetap mudah dibaca saat retry.
            console.error("RabbitMQ not ready, retrying in 3 seconds:", ex.message);
            // Menunda 3 detik sebelum mencoba reconnect agar tidak spam broker.
            await new Promise(resolve => setTimeout(resolve, 3000));
        }
    }
}

// Mendaftarkan route HTTP POST /order yang menerima data order JSON dari client.
app.post("/order", async (req, res) => {
    // Mengambil field "order" dari body JSON request (payload: {"order": {...}}).
    const { order } = req.body;
    try {
        // Menerbitkan order ke queue RabbitMQ dan menunggu proses publish selesai sebelum menjawab client.
        await createOrder(order);
        // Mengembalikan payload order sebagai respons sukses ke client.
        res.send(order);
    } catch (ex) {
        // Menampilkan kegagalan publish ke log container untuk keperluan debugging.
        console.error("Failed to publish order to queue:", ex.message);
        // Mengembalikan HTTP 500 agar client tahu pesan gagal diterbitkan ke broker.
        res.status(500).send("Failed to publish order to queue");
    }
});

// Membuat helper async yang mengirim satu order ke queue sebagai Buffer JSON.
const createOrder = async order => {
    // Mengirim pesan ke queue dengan isi order yang di-serialize menjadi string JSON lalu dikonversi ke Buffer (format yang diminta amqplib).
    await channel.sendToQueue(queue, Buffer.from(JSON.stringify(order)));
    // Menandai bahwa order berhasil diterbitkan ke broker.
    console.log("Order succesfully created!")
};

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

// Menjalankan HTTP server pada semua interface (0.0.0.0) agar container bisa diakses dari luar (penting saat port diterbitkan dengan -p).
app.listen(port, "0.0.0.0", () => {
    // Menampilkan port aktif ketika server siap menerima request.
    console.log(`Server running at ${port}`);
});
