// State
let steps = [];

// DOM Elements
const sourceScript = document.getElementById('sourceScript');
const stepsContainer = document.getElementById('stepsContainer');
const stepTemplate = document.getElementById('step-template');
const domainInput = document.getElementById('domainInput');
const resultBox = document.getElementById('result-box');

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    addStep();
    loadScriptsList(); // Load analytics list if available
});

// --- Tab Switching ---
function switchTab(tabId) {
    // Hide all contents
    document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
    // Deactivate nav items
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));

    // Show target
    document.getElementById(`tab-${tabId}`).classList.remove('hidden');
    // Activate nav item
    const navItems = document.querySelectorAll('.nav-item');
    if (tabId === 'setup') navItems[0].classList.add('active');
    if (tabId === 'analytics') navItems[1].classList.add('active');
    if (tabId === 'settings') navItems[2].classList.add('active');

    // Update Title
    const titles = {
        'setup': 'Setup Key System',
        'analytics': 'Analytics',
        'settings': 'Settings'
    };
    document.getElementById('page-title').textContent = titles[tabId];
}

// --- Obfuscation Logic (Ported from Fatality) ---
function hexEncode(str) {
    let hex = '';
    for(let i = 0; i < str.length; i++) {
        hex += ('0' + str.charCodeAt(i).toString(16)).slice(-2);
    }
    return hex;
}

function genJunk(n=15) {
    const p = [
        'local _=tick()',
        'for i=1,1 do break end',
        'if false then end',
        'local t={}',
        'spawn(function()end)',
        'math.randomseed(tick())',
        'local x=0;x=nil'
    ];
    let j = ''; 
    for(let i=0;i<n;i++) j+=p[Math.floor(Math.random()*p.length)]+'\n';
    return j;
}

function xorStr(s,k) {
    let r='';
    for(let i=0;i<s.length;i++) 
        r+=String.fromCharCode(s.charCodeAt(i)^k.charCodeAt(i%k.length));
    return r;
}

function genKey(l=24) {
    const c='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let k='';
    for(let i=0;i<l;i++) k+=c[Math.floor(Math.random()*c.length)];
    return k;
}

function escapeLua(s) {
    return s.replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/\n/g,'\\n');
}

function obfuscateString(input) {
    const key = genKey();
    const xored = xorStr(input, key);
    const hexed = hexEncode(xored);
    const junk1 = genJunk(12+Math.floor(Math.random()*8));
    const junk2 = genJunk(10+Math.floor(Math.random()*6));

    const obfCode = `--Secured by Fatality obfuscator v5
local k="${escapeLua(key)}"
local h="`+hexed+`"
${junk1}
local function h2b(h)
    local s=""
    for i=1,#h,2 do
        s=s..string.char(tonumber(h:sub(i,i+1),16))
    end
    return s
end
local function d(s)
    local r=""
    for i=1,#s do
        r=r..string.char(bit32.bxor(string.byte(s,i),string.byte(k,(i-1)%#k+1)))
    end
    return r
end
${junk2}
pcall(loadstring(d(h2b(h))))`;
    return obfCode;
}

function obfuscateScript() {
    const input = sourceScript.value;
    if(!input.trim()) {
        alert('Please enter some code to obfuscate!');
        return;
    }
    sourceScript.value = obfuscateString(input);
    alert('Script Obfuscated Successfully!');
}

// --- Step Builder Logic ---

function addStep() {
    const clone = stepTemplate.cloneNode(true);
    clone.id = ''; // Remove template ID
    clone.style.display = 'block';
    clone.classList.add('step-entry'); // For selection
    
    // Add event listener to delete button
    const deleteBtn = clone.querySelector('.delete-step');
    deleteBtn.onclick = () => {
        clone.remove();
        updateStepNumbers();
    };

    stepsContainer.appendChild(clone);
    updateStepNumbers();
}

function updateStepNumbers() {
    const entries = stepsContainer.querySelectorAll('.step-entry');
    entries.forEach((entry, index) => {
        entry.querySelector('.step-number').textContent = `Step #${index + 1}`;
    });
}

// --- API & Creation Logic ---

async function createSystem() {
    const scriptContent = sourceScript.value;
    const domain = domainInput.value.trim();

    if (!scriptContent.trim()) {
        alert('Please provide a script first!');
        return;
    }
    if (!domain) {
        alert('Please enter a Domain ID (e.g. my-script-v1)');
        return;
    }

    // Collect steps
    const stepEntries = stepsContainer.querySelectorAll('.step-entry');
    const systemSteps = [];
    let valid = true;

    stepEntries.forEach((entry) => {
        const title = entry.querySelector('.step-title').value;
        const url = entry.querySelector('.step-url').value;
        if (!title || !url) {
            valid = false;
        }
        systemSteps.push({ title, url });
    });

    if (!valid || systemSteps.length === 0) {
        alert('Please fill in all steps!');
        return;
    }

    // 1. Generate the Key
    const sessionKey = genKey(32); 

    // 2. Generate the Loadstring Content (The Loader)
    const loaderLua = generateLuaLoader(scriptContent, sessionKey, domain);
    
    // Obfuscate the Loader itself
    const finalScript = obfuscateString(loaderLua);

    // 3. Send to Server
    try {
        const response = await fetch('/api/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                domain: domain,
                script: finalScript,
                steps: systemSteps,
                key: sessionKey
            })
        });

        const data = await response.json();

        if (data.success) {
            // Show Results
            resultBox.classList.remove('hidden');
            const cleanDomain = data.domain;
            
            const rawUrl = `${window.location.origin}/raw/${cleanDomain}`;
            const siteUrl = `${window.location.origin}/keysystem/${cleanDomain}`;

            document.getElementById('res-loadstring').value = `loadstring(game:HttpGet("${rawUrl}"))()`;
            document.getElementById('res-site').value = siteUrl;

            alert('System Created Successfully!');
            loadScriptsList(); // Refresh analytics list
        } else {
            alert('Error creating system: ' + data.error);
        }

    } catch (e) {
        alert('Failed to connect to server. Ensure server.js is running.');
        console.error(e);
    }
}

function generateLuaLoader(obfuscatedScript, expectedKey, domainName) {
    const keyUrl = `${window.location.origin}/keysystem/${domainName.toLowerCase()}`;
    const validateUrl = `${window.location.origin}/api/validate/${domainName.toLowerCase()}`;
    
    // We escape the obfuscated script to ensure it doesn't break the Lua string if it contains backticks or special chars
    // But since obfuscatedScript is already a string variable in JS, we just need to place it carefully.
    // The obfuscated script itself is safe to run.
    
    return `-- Generated by KeyGuard System
-- Domain: ${domainName}

local key_url = "${keyUrl}"
local validate_url = "${validateUrl}"

-- UI Creation
local ScreenGui = Instance.new("ScreenGui")
local MainFrame = Instance.new("Frame")
local UICorner = Instance.new("UICorner")
local Shadow = Instance.new("ImageLabel")
local Title = Instance.new("TextLabel")
local SubTitle = Instance.new("TextLabel")
local KeyInput = Instance.new("TextBox")
local KeyInputCorner = Instance.new("UICorner")
local GetKeyBtn = Instance.new("TextButton")
local GetKeyCorner = Instance.new("UICorner")
local VerifyBtn = Instance.new("TextButton")
local VerifyCorner = Instance.new("UICorner")
local StatusLabel = Instance.new("TextLabel")
local CloseBtn = Instance.new("TextButton")

-- Parent to CoreGui or PlayerGui
local parent = game:GetService("CoreGui")
if not pcall(function() ScreenGui.Parent = parent end) then
    ScreenGui.Parent = game:GetService("Players").LocalPlayer:WaitForChild("PlayerGui")
end

-- Main Frame Styling
MainFrame.Name = "MainFrame"
MainFrame.Parent = ScreenGui
MainFrame.BackgroundColor3 = Color3.fromRGB(25, 25, 30)
MainFrame.Position = UDim2.new(0.5, -175, 0.5, -125)
MainFrame.Size = UDim2.new(0, 350, 0, 250)
MainFrame.BorderSizePixel = 0
MainFrame.Active = true
MainFrame.Draggable = true

UICorner.CornerRadius = UDim.new(0, 12)
UICorner.Parent = MainFrame

-- Title
Title.Name = "Title"
Title.Parent = MainFrame
Title.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
Title.BackgroundTransparency = 1.000
Title.Position = UDim2.new(0, 20, 0, 20)
Title.Size = UDim2.new(0, 310, 0, 30)
Title.Font = Enum.Font.GothamBold
Title.Text = "FATALITY KEY SYSTEM"
Title.TextColor3 = Color3.fromRGB(255, 255, 255)
Title.TextSize = 24.000
Title.TextXAlignment = Enum.TextXAlignment.Left

SubTitle.Name = "SubTitle"
SubTitle.Parent = MainFrame
SubTitle.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
SubTitle.BackgroundTransparency = 1.000
SubTitle.Position = UDim2.new(0, 20, 0, 50)
SubTitle.Size = UDim2.new(0, 310, 0, 20)
SubTitle.Font = Enum.Font.Gotham
SubTitle.Text = "Please enter your key to continue"
SubTitle.TextColor3 = Color3.fromRGB(150, 150, 160)
SubTitle.TextSize = 14.000
SubTitle.TextXAlignment = Enum.TextXAlignment.Left

-- Input Box
KeyInput.Name = "KeyInput"
KeyInput.Parent = MainFrame
KeyInput.BackgroundColor3 = Color3.fromRGB(35, 35, 40)
KeyInput.Position = UDim2.new(0, 20, 0, 90)
KeyInput.Size = UDim2.new(0, 310, 0, 45)
KeyInput.Font = Enum.Font.Gotham
KeyInput.PlaceholderText = "Enter Key Here..."
KeyInput.Text = ""
KeyInput.TextColor3 = Color3.fromRGB(255, 255, 255)
KeyInput.PlaceholderColor3 = Color3.fromRGB(100, 100, 110)
KeyInput.TextSize = 14.000

KeyInputCorner.CornerRadius = UDim.new(0, 8)
KeyInputCorner.Parent = KeyInput

-- Get Key Button
GetKeyBtn.Name = "GetKeyBtn"
GetKeyBtn.Parent = MainFrame
GetKeyBtn.BackgroundColor3 = Color3.fromRGB(45, 45, 50)
GetKeyBtn.Position = UDim2.new(0, 20, 0, 150)
GetKeyBtn.Size = UDim2.new(0, 150, 0, 40)
GetKeyBtn.Font = Enum.Font.GothamBold
GetKeyBtn.Text = "GET KEY"
GetKeyBtn.TextColor3 = Color3.fromRGB(200, 200, 200)
GetKeyBtn.TextSize = 14.000

GetKeyCorner.CornerRadius = UDim.new(0, 8)
GetKeyCorner.Parent = GetKeyBtn

-- Verify Button
VerifyBtn.Name = "VerifyBtn"
VerifyBtn.Parent = MainFrame
VerifyBtn.BackgroundColor3 = Color3.fromRGB(99, 102, 241) -- Indigo Accent
VerifyBtn.Position = UDim2.new(0, 180, 0, 150)
VerifyBtn.Size = UDim2.new(0, 150, 0, 40)
VerifyBtn.Font = Enum.Font.GothamBold
VerifyBtn.Text = "VERIFY"
VerifyBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
VerifyBtn.TextSize = 14.000

VerifyCorner.CornerRadius = UDim.new(0, 8)
VerifyCorner.Parent = VerifyBtn

-- Status Label
StatusLabel.Name = "StatusLabel"
StatusLabel.Parent = MainFrame
StatusLabel.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
StatusLabel.BackgroundTransparency = 1.000
StatusLabel.Position = UDim2.new(0, 20, 0, 205)
StatusLabel.Size = UDim2.new(0, 310, 0, 20)
StatusLabel.Font = Enum.Font.Gotham
StatusLabel.Text = ""
StatusLabel.TextColor3 = Color3.fromRGB(239, 68, 68) -- Red
StatusLabel.TextSize = 13.000

-- Close Button (X)
CloseBtn.Name = "CloseBtn"
CloseBtn.Parent = MainFrame
CloseBtn.BackgroundColor3 = Color3.fromRGB(255, 255, 255)
CloseBtn.BackgroundTransparency = 1.000
CloseBtn.Position = UDim2.new(1, -35, 0, 10)
CloseBtn.Size = UDim2.new(0, 25, 0, 25)
CloseBtn.Font = Enum.Font.GothamBold
CloseBtn.Text = "X"
CloseBtn.TextColor3 = Color3.fromRGB(150, 150, 160)
CloseBtn.TextSize = 18.000

-- Logic

CloseBtn.MouseButton1Click:Connect(function()
    ScreenGui:Destroy()
end)

GetKeyBtn.MouseButton1Click:Connect(function()
    if setclipboard then
        setclipboard(key_url)
        GetKeyBtn.Text = "COPIED!"
        wait(1)
        GetKeyBtn.Text = "GET KEY"
    else
        GetKeyBtn.Text = "NO CLIPBOARD"
    end
end)

VerifyBtn.MouseButton1Click:Connect(function()
    local ok = false
    local url = validate_url.."?key="..KeyInput.Text
    local success, resp = pcall(function()
        return game:HttpGet(url)
    end)
    if success and resp and string.find(resp, '"ok":true') then
        ok = true
    end

    if ok then
        StatusLabel.TextColor3 = Color3.fromRGB(16, 185, 129)
        StatusLabel.Text = "Success! Loading..."
        wait(0.5)
        ScreenGui:Destroy()
        ${obfuscatedScript}
    else
        StatusLabel.TextColor3 = Color3.fromRGB(239, 68, 68)
        StatusLabel.Text = "Invalid Key. Please try again."
        KeyInput.Text = ""
    end
end)
`;
}

function copyToClipboard(elementId) {
    const el = document.getElementById(elementId);
    el.select();
    document.execCommand('copy');
    // Visual feedback could be added here
}

// --- Analytics Logic ---

let analyticsCache = [];

async function loadScriptsList() {
    try {
        const res = await fetch('/api/list');
        analyticsCache = await res.json();
        
        const select = document.getElementById('analytics-select');
        select.innerHTML = '<option value="">Select a script...</option>';
        
        analyticsCache.forEach(item => {
            const option = document.createElement('option');
            option.value = item.domain;
            option.textContent = item.domain;
            select.appendChild(option);
        });
    } catch (e) {
        console.error("Failed to load analytics list", e);
    }
}

function loadAnalytics() {
    const select = document.getElementById('analytics-select');
    const domain = select.value;
    const display = document.getElementById('stats-display');

    if (!domain) {
        display.classList.add('hidden');
        return;
    }

    const data = analyticsCache.find(x => x.domain === domain);
    if (data) {
        display.classList.remove('hidden');
        document.getElementById('stat-executes').textContent = data.stats.executes;
        document.getElementById('stat-completed').textContent = data.stats.completed;
    }
}
