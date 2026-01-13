import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import axios from 'axios';
import mysql from 'mysql2/promise';
import fs from 'fs';

// 1. Konfigurasi Koneksi MySQL
// const dbConfig = {
//   host: 'localhost',
//   user: 'root',      // sesuaikan dengan user mysql Anda
//   password: '1234', // sesuaikan dengan password mysql Anda
//   database: 'faq'
// };
const dbConfig = {
  host: '194.233.91.179',
  port:'2236',
  user: 'mcp_portaldata',      // sesuaikan dengan user mysql Anda
  password: 'W31ILU9IPZB6EV01GI2C23PD', // sesuaikan dengan password mysql Anda
  database: 'dev_portaldata_sda'
};

const BASE_URL = "https://data.bmkg.go.id/DataMKG/TEWS";
// 2. Inisialisasi Server MCP
const server = new Server(
  { name: "mysql-mcp-server", version: "1.0.0" },
  { capabilities: { tools: {} } }
);
const dbSchema = JSON.parse(fs.readFileSync('./schema.json', 'utf8'));
// 3. Definisikan Tool untuk Qwen 2.5
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [{
    name: "manage_tcctv",
    description: "Tool untuk mengelola data tabel 'tcctv'. Bisa mengambil daftar data (list), menjumlahkan total kamera (sum), dan memfilter berdasarkan kondisi tertentu.",
    inputSchema: {
      type: "object",
      properties: {
        action: { 
          type: "string", 
          enum: ["tampilkan", "hitung", "filter"],
          description: "Pilih 'tampilkan' untuk list, 'hitung' untuk menjumlahkan, atau 'filter' untuk mencari kondisi tertentu."
        },
        kondisi_filter: { 
          type: "string", 
          description: "Kriteria kondisi (misal: 'Baik', 'Rusak'). Digunakan saat action adalah 'filter' atau 'hitung'." 
        }
      },
      required: ["action"]
    }
  },{
        name: "get_merk",
        description: "Mendapatkan informasi data merk barang ",
        inputSchema: {
          type: "object", 
          description: "mendapatkan data data merk aset" 
        }
      },{
  name: "manage_heavy_equipment",
  description: "Tool untuk mengelola data alat berat (tabel talatberat). Bisa untuk menghitung jumlah unit, memfilter berdasarkan kondisi, mencari status perbaikan, atau melihat detail berdasarkan kode/nomor alat.",
  inputSchema: {
    type: "object",
    properties: {
      action: { 
        type: "string", 
        enum: ["hitung", "cek_kondisi", "cari_detail", "status_perbaikan"],
        description: "Aksi yang diinginkan: hitung total unit, filter kondisi, detail alat, atau status perbaikan."
      },
      filter_value: { 
        type: "string", 
        description: "Nilai filter (misal: 'Baik', 'RTO', atau kode alat seperti 'XS')." 
      }
    },
    required: ["action"]
  }
},{
  name: "get_bmkg_weather",
  description: "Mendapatkan data cuaca resmi dari BMKG berdasarkan nama lokasi di Indonesia.",
  inputSchema: {
    type: "object",
    properties: {
      lokasi_name: { 
        type: "string", 
        description: "Nama kota atau wilayah (contoh: 'jakarta', 'bogor', 'surabaya')." 
      }
    },
    required: ["lokasi_name"]
  }
},{
        name: "get_latest_earthquake",
         type: "string", 
        description: "Mendapatkan data gempa bumi terbaru (M > 5.0) yang berpotensi tsunami",
        inputSchema: {
          type: "object",
          properties: {},
        }
      },{
    name: "query_database",
    description: `Eksekusi query SQL SELECT pada database dev_portaldata_sda. 
                  Gunakan skema berikut sebagai panduan: ${JSON.stringify(dbSchema)}. 
                  Hanya diperbolehkan query SELECT saja.`,
    inputSchema: {
      type: "object",
      properties: {
        sql: { type: "string", description: "Perintah SQL SELECT yang valid" }
      },
      required: ["sql"]
    }
  },
      {
        name: "get_recent_large_earthquakes",
         type: "string", 
        description: "Mendapatkan daftar 15 gempa bumi terkini dengan Magnitudo > 5.0",
        inputSchema: {
          type: "object",
          properties: {},
        }
      },
      {
        name: "get_felt_earthquakes",
         type: "string", 
        description: "Mendapatkan daftar 15 gempa bumi terbaru yang dirasakan",
        inputSchema: {
          type: "object",
          properties: {},
        }
      }]
}));

// --- 2. LOGIKA TOOL ---
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  let endpoint = "";
  if (request.params.name === "manage_tcctv") {
    const { action, kondisi_filter } = request.params.arguments;
    const connection = await mysql.createConnection(dbConfig);
    
    try {
      if (action === "hitung") {
        // Menjumlahkan kolom 'jumlah' (total unit kamera)
        const sql = kondisi_filter 
          ? "SELECT SUM(jumlah) as total FROM tcctv WHERE kondisi = ?" 
          : "SELECT SUM(jumlah) as total FROM tcctv";
        const [rows] = await connection.execute(sql, kondisi_filter ? [kondisi_filter] : []);
        await connection.end();
        return { content: [{ type: "text", text: `Total unit kamera: ${rows[0].total || 0}` }] };
      } 
      
      if (action === "filter") {
        // Mengeluarkan data berdasarkan kondisi
        const [rows] = await connection.execute("SELECT lokasi, jumlah, kondisi, link FROM tcctv WHERE kondisi = ?", [kondisi_filter]);
        await connection.end();
        return { content: [{ type: "text", text: JSON.stringify(rows) }] };
      }

      // Default: Tampilkan semua (limit 10)
      const [rows] = await connection.execute("SELECT * FROM tcctv LIMIT 10");
      await connection.end();
      return { content: [{ type: "text", text: JSON.stringify(rows) }] };

    } catch (error) {
      if (connection) await connection.end();
      return { content: [{ type: "text", text: `DB Error: ${error.message}` }], isError: true };
    }
  }
  if (request.params.name === "query_database") {
    const { sql } = request.params.arguments;
    const connection = await mysql.createConnection(dbConfig);
    // Guardrail: Mencegah perintah berbahaya
    if (!sql.toLowerCase().trim().startsWith("select")) {
      return { isError: true, content: [{ type: "text", text: "Ditolak! Hanya perintah SELECT yang diizinkan." }] };
    }

    try {
      const [rows] = await connection.execute(sql);
      await connection.end();
      return { content: [{ type: "text", text: JSON.stringify(rows) }] };
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: `SQL Error: ${e.message}` }] };
    }
  }
  if (request.params.name === "manage_heavy_equipment") {
  const { action, filter_value } = request.params.arguments;
  const connection = await mysql.createConnection(dbConfig);
  
  try {
    let result;
    switch (action) {
      case "hitung":
        // Menghitung jumlah alat berat berdasarkan status (misal: RTO, Baik)
        const sqlCount = filter_value 
          ? "SELECT status, COUNT(*) as jumlah FROM talatberat WHERE status = ?" 
          : "SELECT status, COUNT(*) as jumlah FROM talatberat GROUP BY status";
        [result] = await connection.execute(sqlCount, filter_value ? [filter_value] : []);
        break;

      case "cek_kondisi":
        // Filter alat berdasarkan kondisi (Baik, Rusak, Tidak ada gps)
        const [rowsKondisi] = await connection.execute(
          "SELECT kode, nomorAlat, kondisi, lokasiOperasi FROM talatberat WHERE kondisi LIKE ?", 
          [`%${filter_value}%`]
        );
        result = rowsKondisi;
        break;

      case "cari_detail":
        // Mencari detail alat berdasarkan kode atau nomor alat
        const [rowsDetail] = await connection.execute(
          "SELECT * FROM talatberat WHERE kode = ? OR nomorAlat = ?", 
          [filter_value, filter_value]
        );
        result = rowsDetail;
        break;

      case "status_perbaikan":
        // Melihat alat yang sedang dalam status perbaikan atau mulai rusak
        const [rowsRusak] = await connection.execute(
          "SELECT kode, nomorAlat, keteranganRusak, mulaiRusak FROM talatberat WHERE status = 'RTO' OR keteranganRusak IS NOT NULL"
        );
        result = rowsRusak;
        break;
    }

    await connection.end();
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  } catch (error) {
    if (connection) await connection.end();
    return { content: [{ type: "text", text: error.message }], isError: true };
  }
}
if (request.params.name === "get_merk") {
    // const id = request.params.arguments.id;
    // Lakukan query ke database Anda
    const { action, kondisi_filter } = request.params.arguments;
    const connection = await mysql.createConnection(dbConfig);
    const [rows] = await connection.execute("SELECT * FROM mmerk");
      await connection.end();
      return { content: [{ type: "text", text: JSON.stringify(rows) }] };
  }
if (request.params.name === "get_bmkg_weather") {
  const { lokasi_name } = request.params.arguments;
  
  // 1. Objek Mapping (Translate) Nama ke Kode Adm4 BMKG
  // Anda bisa memperluas daftar ini sesuai kebutuhan
  const regionMapping = {
    "jakarta": "31",
    "bogor": "32.71",
    "bandung": "32.73",
    "surabaya": "35.78",
    "bekasi": "32.75"
  };

  // Normalisasi input user ke lowercase
  const searchKey = lokasi_name.toLowerCase();
  const adm4Code = regionMapping[searchKey];

  if (!adm4Code) {
    return {
      content: [{ type: "text", text: `Maaf, kode wilayah untuk '${lokasi_name}' belum terdaftar di sistem mapping.` }],
      isError: true
    };
  }

  try {
    // 2. Akses REST API BMKG
    const url = `https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=${adm4Code}`;
    const response = await axios.get(url);
    
    // 3. Ambil data penting saja agar tidak melebihi token limit LLM
    const weatherData = response.data.data[0].cuaca[0][0]; // Sesuaikan dengan struktur JSON BMKG
    
    const resultText = `Prakiraan Cuaca BMKG untuk ${lokasi_name}: 
    - Kondisi: ${weatherData.weather_desc}
    - Suhu: ${weatherData.t}°C
    - Kelembapan: ${weatherData.hu}%`;

    return {
      content: [{ type: "text", text: resultText }]
    };
  } catch (error) {
    return {
      content: [{ type: "text", text: "Gagal menghubungi API BMKG." }],
      isError: true
    };
  }
}
if (request.params.name === "get_latest_earthquake") {
  endpoint = "autogempa.json";
  try {
    const response = await axios.get(`${BASE_URL}/${endpoint}`);
    const data = response.data.Infogempa.gempa;
    
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    };
  } catch (error) {
    return {
      content: [{ type: "text", text: `Error: ${error.message}` }],
      isError: true,
    };
  }
}
if (request.params.name === "get_recent_large_earthquakes") {
  endpoint = "gempaterkini.json";
  try {
    const response = await axios.get(`${BASE_URL}/${endpoint}`);
    const data = response.data.Infogempa.gempa;
    
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    };
  } catch (error) {
    return {
      content: [{ type: "text", text: `Error: ${error.message}` }],
      isError: true,
    };
  }
}
if (request.params.name === "get_felt_earthquakes") {
  endpoint = "gempadirasakan.json";
  try {
    const response = await axios.get(`${BASE_URL}/${endpoint}`);
    const data = response.data.Infogempa.gempa;
    
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    };
  } catch (error) {
    return {
      content: [{ type: "text", text: `Error: ${error.message}` }],
      isError: true,
    };
  }
}
});

const transport = new StdioServerTransport();
try {
  await server.connect(transport);
  console.log("💡 MCP Server Berjalan");
} catch (err) {
  console.error("❌ Gagal menjalankan MCP Server:", err);
}