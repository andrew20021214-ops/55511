const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(bodyParser.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// --- In-Memory Database (For Demo/Vercel ephemeral) ---
// Note: On Vercel (serverless), this resets on cold starts. 
// For production, connect to MongoDB/Postgres/Redis.
const db = {
    systems: new Map(), // domain -> { script, steps, key, activeKeys:Set, stats: { executes: 0, completed: 0 } }
};

function genKey(len = 32) {
    const c = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let k = '';
    for (let i = 0; i < len; i++) k += c[Math.floor(Math.random() * c.length)];
    return k;
}

// --- API Endpoints ---

// 1. Create/Update a Key System
app.post('/api/create', (req, res) => {
    const { domain, script, steps, key } = req.body;

    if (!domain || !script || !steps || !key) {
        return res.status(400).json({ error: 'Missing required fields' });
    }

    const cleanDomain = domain.toLowerCase().replace(/[^a-z0-9-]/g, '');

    // Check if exists
    if (db.systems.has(cleanDomain)) {
        // Update existing? Or Error? Let's update but keep stats.
        const existing = db.systems.get(cleanDomain);
        db.systems.set(cleanDomain, {
            ...existing,
            script,
            steps,
            key,
            lastUpdated: new Date()
        });
    } else {
        db.systems.set(cleanDomain, {
            script,
            steps,
            key,
            activeKeys: new Set(),
            stats: { executes: 0, completed: 0 },
            created: new Date()
        });
    }

    res.json({ success: true, domain: cleanDomain });
});

// 2. Get Raw Script (Loadstring)
app.get('/raw/:domain', (req, res) => {
    const domain = req.params.domain.toLowerCase();
    const system = db.systems.get(domain);

    if (!system) {
        return res.status(404).send('-- Script not found');
    }

    // Increment Execute Count
    system.stats.executes++;
    
    // Serve the script
    res.set('Content-Type', 'text/plain');
    res.send(system.script);
});

// 3. Serve Key System Page (Dynamic HTML)
app.get('/keysystem/:domain', (req, res) => {
    const domain = req.params.domain.toLowerCase();
    const system = db.systems.get(domain);

    if (!system) {
        return res.status(404).send('<h1>Key System Not Found</h1>');
    }

    // Generate the HTML dynamically
    const html = generateClientHtml(system.steps, domain);
    res.send(html);
});

// 4. Verify Key / Complete Step (API for the Key System Page)
app.post('/api/complete/:domain', (req, res) => {
    const domain = req.params.domain.toLowerCase();
    const system = db.systems.get(domain);

    if (!system) {
        return res.status(404).json({ error: 'Not found' });
    }

    // Increment Completed Count
    system.stats.completed++;
    
    // Generate a unique session key and store in active set
    const newKey = genKey(32);
    system.activeKeys.add(newKey);
    
    // Return the key
    res.json({ success: true, key: newKey });
});

// 5. Get Analytics (List of scripts)
app.get('/api/list', (req, res) => {
    const list = [];
    db.systems.forEach((val, key) => {
        list.push({
            domain: key,
            stats: val.stats
        });
    });
    res.json(list);
});

// 6. Validate dynamic key
app.get('/api/validate/:domain', (req, res) => {
    const domain = req.params.domain.toLowerCase();
    const { key } = req.query;
    const system = db.systems.get(domain);

    if (!system) {
        return res.status(404).json({ ok: false, error: 'Not found' });
    }
    if (!key) {
        return res.status(400).json({ ok: false, error: 'Missing key' });
    }

    if (system.activeKeys && system.activeKeys.has(key)) {
        // single-use: remove after validation
        system.activeKeys.delete(key);
        return res.json({ ok: true });
    }
    return res.json({ ok: false });
});

// --- Helper Functions ---

function generateClientHtml(steps, domain) {
    const stepsJson = JSON.stringify(steps);
    
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Key Verification</title>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap" rel="stylesheet">
    <style>
        body { 
            background: #0f1014; 
            color: white; 
            font-family: 'Inter', sans-serif; 
            display: flex; 
            align-items: center; 
            justify-content: center; 
            min-height: 100vh; 
            margin: 0; 
        }
        .container { 
            background: #1b1c21; 
            padding: 2.5rem; 
            border-radius: 16px; 
            width: 450px; 
            text-align: center; 
            border: 1px solid #2d2f36; 
            box-shadow: 0 10px 30px rgba(0,0,0,0.5);
        }
        h1 { color: #6366f1; margin-bottom: 8px; font-weight: 600; }
        p { color: #9ca3af; margin-bottom: 30px; }
        
        .step { 
            background: #15161a; 
            padding: 16px; 
            margin: 12px 0; 
            border-radius: 10px; 
            border: 1px solid #2d2f36; 
            display: flex; 
            justify-content: space-between; 
            align-items: center; 
            transition: all 0.3s ease;
        }
        .step.completed {
            border-color: #10b981;
            background: rgba(16, 185, 129, 0.1);
        }
        .step-info { text-align: left; }
        .step-title { font-weight: 600; font-size: 0.95rem; }
        
        .btn { 
            background: #6366f1; 
            color: white; 
            border: none; 
            padding: 8px 16px; 
            border-radius: 6px; 
            cursor: pointer; 
            text-decoration: none; 
            font-size: 0.9rem; 
            font-weight: 500;
            transition: all 0.2s;
        }
        .btn:hover { background: #4f46e5; }
        .btn.done { 
            background: #10b981; 
            pointer-events: none; 
        }

        .hidden { display: none; }
        
        #key-box { 
            margin-top: 25px; 
            background: #000; 
            padding: 15px; 
            border: 1px solid #6366f1; 
            border-radius: 8px;
            word-break: break-all; 
            color: #10b981; 
            font-family: monospace; 
            font-size: 1.1rem;
        }
        
        .loader {
            border: 3px solid #f3f3f3;
            border-radius: 50%;
            border-top: 3px solid #6366f1;
            width: 16px;
            height: 16px;
            animation: spin 1s linear infinite;
            display: inline-block;
        }
        @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
    </style>
</head>
<body>
    <div class="container">
        <h1>Key Guard</h1>
        <p>Complete steps to unlock your key</p>
        
        <div id="steps-list"></div>
        
        <div id="final-section" class="hidden">
            <h3 style="color: #10b981; margin-bottom: 10px;">Success!</h3>
            <div id="key-box">Generating...</div>
            <p style="font-size: 12px; margin-top: 10px;">Put this in your script: <code>_G.KeyInput = "KEY"</code></p>
        </div>
    </div>

    <script>
        const steps = ${stepsJson};
        const domain = "${domain}";
        const stepsList = document.getElementById('steps-list');
        let completedCount = 0;

        // Render Steps
        steps.forEach((step, index) => {
            const stepEl = document.createElement('div');
            stepEl.className = 'step';
            stepEl.id = 'step-' + index;
            stepEl.innerHTML = \`
                <div class="step-info">
                    <div class="step-title">\${step.title}</div>
                </div>
                <div>
                    <a href="\${step.url}" target="_blank" class="btn" onclick="startStep(\${index}, this)">Go</a>
                </div>
            \`;
            stepsList.appendChild(stepEl);
        });

        function startStep(index, btn) {
            if(btn.innerText === "Done") return;

            btn.innerHTML = '<div class="loader"></div>';
            
            // 15 seconds wait time (Simulated check)
            setTimeout(() => {
                btn.innerText = "Done";
                btn.classList.add('done');
                
                // Highlight row green
                document.getElementById('step-' + index).classList.add('completed');
                
                checkAllDone();
            }, 15000); 
        }

        function checkAllDone() {
            completedCount++;
            if (completedCount === steps.length) {
                getKey();
            }
        }

        async function getKey() {
            document.getElementById('final-section').classList.remove('hidden');
            
            try {
                const res = await fetch('/api/complete/' + domain, { method: 'POST' });
                const data = await res.json();
                
                if (data.success) {
                    document.getElementById('key-box').innerText = data.key;
                } else {
                    document.getElementById('key-box').innerText = "Error fetching key";
                }
            } catch (e) {
                document.getElementById('key-box').innerText = "Connection Error";
            }
        }
    </script>
</body>
</html>`;
}

// Start Server
app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});

module.exports = app; // For Vercel
