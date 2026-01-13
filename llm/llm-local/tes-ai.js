import ollama from 'ollama';

async function testConnection() {
  const modelName = 'qwen2.5:14b';
  const prompt = 'Siapa namamu dan apa spesialisasi codingmu? Jawab singkat.';

  console.log(`[1] Mencoba menghubungi Ollama...`);
  console.log(`[2] Mengirim prompt ke model: ${modelName}\n`);

  // Catat waktu mulai
  const start = Date.now();

  try {
    const response = await ollama.chat({
      model: modelName,
      messages: [{ role: 'user', content: prompt }],
      stream: false, // Kita matikan stream untuk tes koneksi sederhana
    });

    const end = Date.now();
    const duration = (end - start) / 1000;

    console.log(`--- RESPON MODEL ---`);
    console.log(response.message.content);
    console.log(`--------------------\n`);
    
    console.log(`✅ Status: Terhubung!`);
    console.log(`⏱️ Waktu Respon: ${duration.toFixed(2)} detik`);

  } catch (error) {
    console.error(`❌ Gagal terhubung!`);
    console.error(`Pesan Error: ${error.message}`);
    console.log(`\nPastikan:`);
    console.log(`1. Ollama sudah di-install dan sedang berjalan.`);
    console.log(`2. Model "${modelName}" sudah di-download (ollama pull ${modelName}).`);
  }
}

testConnection();