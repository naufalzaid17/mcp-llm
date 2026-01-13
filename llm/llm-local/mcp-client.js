import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import ollama from 'ollama';

async function jalankanAgent() {
  const transport = new StdioClientTransport({
    command: "node",
    args: ["index.js"], // Pastikan ini mengarah ke file server MCP (index2.js)
    cwd: "D:\\riset_ai\\connect_mcp"
  });

  const mcpClient = new Client({ name: "Vector16-Agent", version: "1.0.0" });
  await mcpClient.connect(transport);

  const { tools } = await mcpClient.listTools();
  const userPrompt = "cari informasi waduk tomang?";

  console.log("🤔 Qwen sedang menganalisis permintaan...");

  const systemInstruction = `
Anda adalah Database Agent profesional. 
Tugas Anda:
1. JANGAN PERNAH menampilkan query SQL kepada user secara langsung.
2. Jika user bertanya tentang data (Alat Berat, CCTV, Pompa), Anda WAJIB memanggil tool 'query_database'.
3. Gunakan skema yang diberikan untuk menyusun query SELECT yang akurat.
4. Setelah mendapatkan data dari tool, rangkum hasilnya dalam bahasa Indonesia yang ramah dan informatif.
PENTING:
- Tabel pompa adalah 'tpompa' (BUKAN 'pompa' atau 'm_pompa').
- Selalu gunakan 'SELECT *' jika user minta list data.
- Jika tool memberikan error, beritahu user error spesifiknya, jangan hanya minta maaf.
`;

  // Pemanggilan pertama untuk mendapatkan Niat (Intent) AI
  const response = await ollama.chat({
    model: 'qwen2.5:14b',
    messages: [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: userPrompt }
    ],
    tools: tools.map(t => ({
      type: 'function',
      function: { 
        name: t.name, 
        description: t.description, 
        parameters: t.inputSchema 
      }
    }))
  });

  // Siapkan history pesan
  const messages = [
    { role: 'system', content: systemInstruction },
    { role: 'user', content: userPrompt },
    response.message 
  ];

  // 2. CEK: Apakah AI memanggil tool?
  if (response.message.tool_calls && response.message.tool_calls.length > 0) {
    for (const call of response.message.tool_calls) {
      console.log(`🚀 Menjalankan Tool: ${call.function.name}...`);
      console.log(`📝 Query SQL: ${call.function.arguments.sql || call.function.arguments.sql_query}`);
      
      try {
        // PERBAIKAN: Gunakan mcpClient (sesuai definisi di atas)
        const result = await mcpClient.callTool({
          name: call.function.name,
          arguments: call.function.arguments
        });

        // // Masukkan HASIL DATABASE ke dalam history
        messages.push({
          role: 'tool',
          content: result.content[0].text, 
          name: call.function.name
        });

        const rawData = result.content[0].text;
        
        // Parsing ke JSON agar bisa ditampilkan dengan rapi
        const jsonData = JSON.parse(rawData);

        // console.log("\n✅ DATA DARI DATABASE:");
        // if (jsonData.length > 0) {
        //     console.table(jsonData); // Menampilkan data dalam bentuk tabel di terminal
        // } else {
        //     console.log("Data kosong atau tidak ditemukan.");
        // }
        // ---------------



      } catch (error) {
        console.error("❌ Gagal eksekusi tool:", error.message);
      }

      
    }

    // // 3. Minta AI merangkum hasil akhir
    console.log("📊 Menyusun ringkasan data...");
    const finalResponse = await ollama.chat({
      model: 'mistral:7b',
      messages: messages
    });

    console.log("\n✅ JAWABAN AKHIR:\n", finalResponse.message.content);
  } else {
    // Jika AI hanya menjawab teks tanpa tool
    console.log("\n⚠️ AI Menjawab tanpa database:\n", response.message.content);
  }

  await transport.close();
}

jalankanAgent().catch(console.error);