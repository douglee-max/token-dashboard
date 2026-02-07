const express = require('express');
const axios = require('axios');
const bodyParser = require('body-parser');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;
const DATA_FILE = path.join(__dirname, 'usage.json');

app.use(bodyParser.json());
app.use(express.static('public'));

// Helper to update usage
function updateUsage(provider, usage) {
    const today = new Date().toISOString().split('T')[0];
    let data = {};
    if (fs.existsSync(DATA_FILE)) {
        try {
            data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        } catch (e) {
            console.error("Error reading usage file:", e);
        }
    }

    if (!data[today]) data[today] = {};
    if (!data[today][provider]) data[today][provider] = { input: 0, output: 0, total: 0, requests: 0 };

    data[today][provider].input += (usage.prompt_tokens || 0);
    data[today][provider].output += (usage.completion_tokens || 0);
    data[today][provider].total += (usage.total_tokens || 0);
    data[today][provider].requests += 1;

    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
    return data[today][provider];
}

// Helper to get usage
function getUsage() {
    const today = new Date().toISOString().split('T')[0];
    if (fs.existsSync(DATA_FILE)) {
        try {
            const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
            return data[today] || {};
        } catch (e) {
            return {};
        }
    }
    return {};
}

// API Endpoints
app.post('/api/chat', async (req, res) => {
    const { provider, apiKey, model, prompt } = req.body;
    
    try {
        let responseText = '';
        let usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

        if (provider === 'gemini') {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${model || 'gemini-1.5-flash'}:generateContent?key=${apiKey}`;
            const response = await axios.post(url, {
                contents: [{ parts: [{ text: prompt }] }]
            });
            
            const candidate = response.data.candidates[0];
            responseText = candidate.content.parts[0].text;
            
            // Gemini usage metadata structure
            if (response.data.usageMetadata) {
                usage.prompt_tokens = response.data.usageMetadata.promptTokenCount;
                usage.completion_tokens = response.data.usageMetadata.candidatesTokenCount;
                usage.total_tokens = response.data.usageMetadata.totalTokenCount;
            }
        } else if (provider === 'openai') {
            const response = await axios.post('https://api.openai.com/v1/chat/completions', {
                model: model || 'gpt-4o',
                messages: [{ role: 'user', content: prompt }]
            }, {
                headers: { 'Authorization': `Bearer ${apiKey}` }
            });

            responseText = response.data.choices[0].message.content;
            usage = response.data.usage;
        } else if (provider === 'claude') {
            const response = await axios.post('https://api.anthropic.com/v1/messages', {
                model: model || 'claude-3-5-sonnet-20240620',
                max_tokens: 1024,
                messages: [{ role: 'user', content: prompt }]
            }, {
                headers: {
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01',
                    'content-type': 'application/json'
                }
            });

            responseText = response.data.content[0].text;
            usage = {
                prompt_tokens: response.data.usage.input_tokens,
                completion_tokens: response.data.usage.output_tokens,
                total_tokens: response.data.usage.input_tokens + response.data.usage.output_tokens
            };
        } else {
            return res.status(400).json({ error: 'Invalid provider' });
        }

        const currentUsage = updateUsage(provider, usage);
        res.json({ result: responseText, usage, currentTotal: currentUsage });

    } catch (error) {
        console.error('API Error:', error.response ? error.response.data : error.message);
        res.status(500).json({ error: error.response ? JSON.stringify(error.response.data) : error.message });
    }
});

app.get('/api/usage', (req, res) => {
    res.json(getUsage());
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
