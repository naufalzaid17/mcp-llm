import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import ollama from 'ollama';
import express from 'express';

const app = express();
app.use(express.json()); // Agar bisa menerima body JSON

const PORT = 3000;

// Fungsi inti Agent yang dimodifikasi untuk menerima parameter input
async function runAgentLogic(userPrompt) {
  const transport = new StdioClientTransport({
    command: "node",
    args: ["index.js"],
    cwd: "D:\\riset_ai\\connect_mcp"
  });

  const mcpClient = new Client({ name: "Vector16-Agent", version: "1.0.0" });
  await mcpClient.connect(transport);

  try {
    const { tools } = await mcpClient.listTools();
    
    // 1. Kirim prompt awal ke Ollama
    const response = await ollama.chat({
      model: 'qwen2.5:14b',
      messages: [{ role: 'user', content: userPrompt }],
      tools: tools.map(t => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.inputSchema
        }
      }))
    });

    const conversationHistory = [
      { role: 'user', content: userPrompt },
      response.message
    ];

    // 2. Cek Tool Calls
    if (response.message.tool_calls && response.message.tool_calls.length > 0) {
      for (const tool of response.message.tool_calls) {
        const toolResult = await mcpClient.callTool({
          name: tool.function.name,
          arguments: tool.function.arguments
        });

        conversationHistory.push({
          role: 'tool',
          name: tool.function.name,
          content: toolResult.content[0].text
        });
      }

      // 3. Minta rangkuman final
      const finalResponse = await ollama.chat({
        model: 'qwen2.5:14b',
        messages: conversationHistory
      });

      return finalResponse.message.content;
    } else {
      return response.message.content;
    }
  } finally {
    // Selalu tutup transport setelah selesai agar tidak terjadi memory leak/zombie process
    await transport.close();
  }
}

// --- ENDPOINT API ---

app.post('/ask', async (req, res) => {
  const { prompt } = req.body;

  if (!prompt) {
    return res.status(400).json({ error: "Prompt harus diisi" });
  }

  try {
    console.log(`📩 Menerima permintaan: ${prompt}`);
    const result = await runAgentLogic(prompt);
    res.json({ status: "success", answer: result });
  } catch (error) {
    console.error("Error Detail:", error);
    res.status(500).json({ status: "error", message: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 MCP Agent Server berjalan di http://localhost:${PORT}`);
  console.log(`💡 Gunakan endpoint POST /ask dengan body { "prompt": "..." }`);
});