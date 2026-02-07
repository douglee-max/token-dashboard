const app = {
    state: {
        activeTab: 'dashboard',
        provider: 'gemini',
        models: {
            gemini: ['gemini-1.5-flash', 'gemini-1.5-pro'],
            openai: ['gpt-4o', 'gpt-4-turbo', 'gpt-3.5-turbo'],
            claude: ['claude-3-5-sonnet-20240620', 'claude-3-opus-20240229']
        }
    },

    init() {
        this.cacheDOM();
        this.bindEvents();
        this.loadSettings();
        this.updateModelSelect();
        this.fetchUsageData();

        // Auto-refresh usage every 30 seconds
        setInterval(() => this.fetchUsageData(), 30000);
    },

    cacheDOM() {
        this.dom = {
            navItems: document.querySelectorAll('.nav-item'),
            views: document.querySelectorAll('.view'),
            pageTitle: document.getElementById('page-title'),

            // Settings
            apiKeys: {
                gemini: document.getElementById('gemini-key'),
                openai: document.getElementById('openai-key'),
                claude: document.getElementById('claude-key')
            },
            saveSettingsBtn: document.getElementById('save-settings'),

            // Chat
            chatProvider: document.getElementById('chat-provider'),
            chatModel: document.getElementById('chat-model'),
            chatInput: document.getElementById('chat-input'),
            sendBtn: document.getElementById('send-btn'),
            messages: document.getElementById('chat-messages'),
            lastUsage: document.getElementById('last-usage-display'),

            // Dashboard Stats
            stats: {
                gemini: {
                    input: document.getElementById('gemini-input'),
                    output: document.getElementById('gemini-output'),
                    total: document.getElementById('gemini-total'),
                    requests: document.getElementById('gemini-requests')
                },
                openai: {
                    input: document.getElementById('openai-input'),
                    output: document.getElementById('openai-output'),
                    total: document.getElementById('openai-total'),
                    requests: document.getElementById('openai-requests')
                },
                claude: {
                    input: document.getElementById('claude-input'),
                    output: document.getElementById('claude-output'),
                    total: document.getElementById('claude-total'),
                    requests: document.getElementById('claude-requests')
                }
            },
            miniTotalTokens: document.getElementById('mini-total-tokens'),
            usageChart: document.getElementById('usage-chart')
        };
    },

    bindEvents() {
        // Navigation
        this.dom.navItems.forEach(item => {
            item.addEventListener('click', (e) => this.switchTab(e.currentTarget.dataset.tab));
        });

        // Settings
        this.dom.saveSettingsBtn.addEventListener('click', () => this.saveSettings());

        // Chat
        this.dom.chatProvider.addEventListener('change', (e) => {
            this.state.provider = e.target.value;
            this.updateModelSelect();
        });

        this.dom.sendBtn.addEventListener('click', () => this.sendMessage());
        this.dom.chatInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.sendMessage();
            }
        });
    },

    switchTab(tabName) {
        this.state.activeTab = tabName;

        // Update Nav
        this.dom.navItems.forEach(item => {
            if (item.dataset.tab === tabName) item.classList.add('active');
            else item.classList.remove('active');
        });

        // Update View
        this.dom.views.forEach(view => {
            if (view.id === `${tabName}-view`) view.classList.add('active');
            else view.classList.remove('active');
        });

        // Update Title
        this.dom.pageTitle.textContent = tabName.charAt(0).toUpperCase() + tabName.slice(1);
    },

    updateModelSelect() {
        const models = this.state.models[this.state.provider];
        this.dom.chatModel.innerHTML = models.map(m => `<option value="${m}">${m}</option>`).join('');
    },

    loadSettings() {
        const keys = JSON.parse(localStorage.getItem('apiKeys') || '{}');
        this.dom.apiKeys.gemini.value = keys.gemini || '';
        this.dom.apiKeys.openai.value = keys.openai || '';
        this.dom.apiKeys.claude.value = keys.claude || '';
    },

    saveSettings() {
        const keys = {
            gemini: this.dom.apiKeys.gemini.value,
            openai: this.dom.apiKeys.openai.value,
            claude: this.dom.apiKeys.claude.value
        };
        localStorage.setItem('apiKeys', JSON.stringify(keys));
        alert('Settings saved!');
    },

    async fetchUsageData() {
        try {
            const res = await fetch('/api/usage');
            const data = await res.json();
            this.updateDashboard(data);
        } catch (error) {
            console.error('Failed to fetch usage:', error);
        }
    },

    updateDashboard(data) {
        let grandTotal = 0;
        const providers = ['gemini', 'openai', 'claude'];

        // Prepare chart data
        const chartData = [];

        providers.forEach(p => {
            const stats = data[p] || { input: 0, output: 0, total: 0, requests: 0 };

            // Update Text Stats
            if (this.dom.stats[p]) {
                this.dom.stats[p].input.textContent = stats.input.toLocaleString();
                this.dom.stats[p].output.textContent = stats.output.toLocaleString();
                this.dom.stats[p].total.textContent = stats.total.toLocaleString();
                this.dom.stats[p].requests.textContent = stats.requests.toLocaleString();
            }

            grandTotal += stats.total;
            chartData.push({ provider: p, total: stats.total });
        });

        this.dom.miniTotalTokens.textContent = grandTotal.toLocaleString();

        // Update Chart
        this.renderChart(chartData);
    },

    renderChart(data) {
        const max = Math.max(...data.map(d => d.total), 1); // Avoid div by zero
        const colors = { gemini: '#8b5cf6', openai: '#10b981', claude: '#f59e0b' };

        this.dom.usageChart.innerHTML = data.map(d => {
            const height = (d.total / max) * 100;
            const percentage = height < 5 ? 5 : height; // Min height for visibility
            return `
                <div class="bar-container">
                    <div class="bar" style="height: ${percentage}%; background-color: ${colors[d.provider]}"></div>
                    <span class="bar-label">${d.provider}</span>
                </div>
            `;
        }).join('');
    },

    async sendMessage() {
        const prompt = this.dom.chatInput.value.trim();
        if (!prompt) return;

        const provider = this.state.provider;
        const model = this.dom.chatModel.value;
        const keys = JSON.parse(localStorage.getItem('apiKeys') || '{}');
        const apiKey = keys[provider];

        if (!apiKey) {
            this.addMessage('system', `Please set an API Key for ${provider} in Settings.`);
            return;
        }

        // UI Updates
        this.addMessage('user', prompt);
        this.dom.chatInput.value = '';
        this.dom.sendBtn.disabled = true;

        try {
            const res = await fetch('/api/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ provider, apiKey, model, prompt })
            });

            const data = await res.json();

            if (data.error) {
                this.addMessage('system', `Error: ${data.error}`);
            } else {
                this.addMessage('ai', data.result);
                this.dom.lastUsage.textContent = `Last Request: ${data.usage.total_tokens} tokens (In: ${data.usage.prompt_tokens}, Out: ${data.usage.completion_tokens})`;

                // Update dashboard immediately with new total
                if (data.currentTotal) {
                    // Ideally we'd trigger a full refresh, but this is okay for now
                    this.fetchUsageData();
                }
            }

        } catch (error) {
            this.addMessage('system', 'Network Error');
        } finally {
            this.dom.sendBtn.disabled = false;
        }
    },

    addMessage(role, text) {
        const div = document.createElement('div');
        div.className = `message ${role}`;
        div.innerHTML = `<div class="message-content">${text}</div>`;
        this.dom.messages.appendChild(div);
        this.dom.messages.scrollTop = this.dom.messages.scrollHeight;
    }
};

document.addEventListener('DOMContentLoaded', () => app.init());
