let peer = null;
let myId = null;
let myName = '';
let activeFriendId = null;

// Lưu kết nối, thông tin, tin nhắn và ván cờ theo ID bạn bè
const connections = {}; // { peerId: DataConnection }
const friends = {};     // { peerId: { id, name } }
const chatLogs = {};    // { peerId: [ { from, text, time } ] }
const games = {};       // { peerId: { board, turn, mySymbol, winner } }

const loginScreen = document.getElementById('login-screen');
const mainScreen = document.getElementById('main-screen');
const usernameInput = document.getElementById('username-input');
const loginBtn = document.getElementById('login-btn');
const myNameEl = document.getElementById('my-name');
const myIdEl = document.getElementById('my-id');
const copyIdBtn = document.getElementById('copy-id-btn');
const searchIdInput = document.getElementById('search-id-input');
const connectBtn = document.getElementById('connect-btn');
const statusMsg = document.getElementById('status-msg');
const friendsList = document.getElementById('friends-list');
const emptyState = document.getElementById('empty-state');
const chatContainer = document.getElementById('chat-container');
const chatFriendName = document.getElementById('chat-friend-name');
const messagesBox = document.getElementById('messages-box');
const chatForm = document.getElementById('chat-form');
const msgInput = document.getElementById('msg-input');
const inviteGameBtn = document.getElementById('invite-game-btn');
const gamePanel = document.getElementById('game-panel');
const gameStatus = document.getElementById('game-status');
const resetGameBtn = document.getElementById('reset-game-btn');
const caroBoard = document.getElementById('caro-board');
const toast = document.getElementById('toast');

function showToast(text) {
    toast.textContent = text;
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 3000);
}

function generateShortId() {
    return 'ZM-' + Math.floor(100000 + Math.random() * 900000);
}

// 1. Đăng nhập & khởi tạo PeerJS
loginBtn.onclick = () => {
    const name = usernameInput.value.trim();
    if (!name) return alert('Vui lòng nhập tên!');
    myName = name;
    loginBtn.disabled = true;
    loginBtn.textContent = 'Đang kết nối...';

    const customId = generateShortId();
    peer = new Peer(customId);

    peer.on('open', (id) => {
        myId = id;
        myNameEl.textContent = myName;
        myIdEl.textContent = myId;
        loginScreen.classList.add('hidden');
        mainScreen.classList.remove('hidden');
    });

    peer.on('connection', (conn) => {
        setupConnection(conn);
    });

    peer.on('error', (err) => {
        statusMsg.classList.remove('hidden');
        statusMsg.textContent = 'Lỗi kết nối: ' + err.type;
        loginBtn.disabled = false;
        loginBtn.textContent = 'Vào ngay';
    });
};

usernameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') loginBtn.click();
});

copyIdBtn.onclick = () => {
    navigator.clipboard.writeText(myId);
    showToast('Đã sao chép ID: ' + myId);
};

// 2. Kết bạn qua ID
connectBtn.onclick = () => {
    const targetId = searchIdInput.value.trim().toUpperCase();
    if (!targetId) return;
    if (targetId === myId) return showToast('Đây là ID của chính bạn!');
    if (connections[targetId]) return openChat(targetId);

    statusMsg.classList.remove('hidden');
    statusMsg.textContent = `Đang kết nối tới ${targetId}...`;

    const conn = peer.connect(targetId, { metadata: { name: myName } });
    setupConnection(conn);
    searchIdInput.value = '';
};

function setupConnection(conn) {
    conn.on('open', () => {
        connections[conn.peer] = conn;
        statusMsg.classList.add('hidden');
        // Gửi thông tin tên của mình sang cho bạn bè
        conn.send({ type: 'hello', name: myName });
    });

    conn.on('data', (data) => {
        const fid = conn.peer;

        if (data.type === 'hello') {
            friends[fid] = { id: fid, name: data.name };
            renderFriends();
            showToast(`${data.name} (${fid}) đã kết nối với bạn!`);
        }

        if (data.type === 'chat') {
            if (!chatLogs[fid]) chatLogs[fid] = [];
            chatLogs[fid].push({ from: 'other', text: data.text, time: data.time });
            if (activeFriendId === fid) {
                renderMessages(fid);
            } else {
                showToast(`Tin nhắn mới từ ${friends[fid]?.name || fid}`);
            }
        }

        if (data.type === 'game_start') {
            games[fid] = {
                board: Array(100).fill(null),
                turn: 'X',
                mySymbol: 'O', // Người nhận lời mời cầm quân O
                winner: null
            };
            if (activeFriendId !== fid) openChat(fid);
            gamePanel.classList.remove('hidden');
            showToast(`${friends[fid]?.name || fid} mời bạn chơi Cờ Caro! Bạn cầm O.`);
            renderBoard(fid);
        }

        if (data.type === 'game_move') {
            const g = games[fid];
            if (!g || g.winner) return;
            g.board[data.index] = data.symbol;
            g.winner = checkWinner(g.board);
            g.turn = data.symbol === 'X' ? 'O' : 'X';
            if (activeFriendId === fid) renderBoard(fid);
        }

        if (data.type === 'game_reset') {
            const g = games[fid];
            if (!g) return;
            g.board = Array(100).fill(null);
            g.turn = 'X';
            g.winner = null;
            if (activeFriendId === fid) renderBoard(fid);
        }
    });

    conn.on('close', () => {
        delete connections[conn.peer];
        showToast(`${friends[conn.peer]?.name || conn.peer} đã ngắt kết nối.`);
        renderFriends();
    });
}

function renderFriends() {
    friendsList.innerHTML = '';
    Object.values(friends).forEach(f => {
        if (!connections[f.id]) return;
        const li = document.createElement('li');
        li.className = `friend-item ${f.id === activeFriendId ? 'active' : ''}`;
        li.innerHTML = `
            <div>
                <strong>${f.name}</strong>
                <div style="font-size:12px;color:#666">${f.id}</div>
            </div>
            <span class="status-dot"></span>
        `;
        li.onclick = () => openChat(f.id);
        friendsList.appendChild(li);
    });
}

function openChat(friendId) {
    activeFriendId = friendId;
    emptyState.classList.add('hidden');
    chatContainer.classList.remove('hidden');
    chatFriendName.textContent = `${friends[friendId]?.name || friendId} (${friendId})`;
    renderFriends();
    renderMessages(friendId);

    if (games[friendId]) {
        gamePanel.classList.remove('hidden');
        renderBoard(friendId);
    } else {
        gamePanel.classList.add('hidden');
    }
}

// 3. Nhắn tin
chatForm.onsubmit = (e) => {
    e.preventDefault();
    const text = msgInput.value.trim();
    if (!text || !activeFriendId || !connections[activeFriendId]) return;

    const time = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    connections[activeFriendId].send({ type: 'chat', text, time });

    if (!chatLogs[activeFriendId]) chatLogs[activeFriendId] = [];
    chatLogs[activeFriendId].push({ from: 'me', text, time });
    renderMessages(activeFriendId);
    msgInput.value = '';
};

function renderMessages(fid) {
    messagesBox.innerHTML = '';
    (chatLogs[fid] || []).forEach(msg => {
        const div = document.createElement('div');
        div.className = `msg ${msg.from}`;
        div.innerHTML = `<div>${escapeHtml(msg.text)}</div><div class="time">${msg.time}</div>`;
        messagesBox.appendChild(div);
    });
    messagesBox.scrollTop = messagesBox.scrollHeight;
}

function escapeHtml(text) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
    return text.replace(/[&<>"']/g, m => map[m]);
}

// 4. Chơi Cờ Caro 10x10
inviteGameBtn.onclick = () => {
    if (!activeFriendId || !connections[activeFriendId]) return;
    games[activeFriendId] = {
        board: Array(100).fill(null),
        turn: 'X',
        mySymbol: 'X', // Người mời cầm quân X
        winner: null
    };
    connections[activeFriendId].send({ type: 'game_start' });
    gamePanel.classList.remove('hidden');
    renderBoard(activeFriendId);
};

resetGameBtn.onclick = () => {
    const g = games[activeFriendId];
    if (!g || !connections[activeFriendId]) return;
    g.board = Array(100).fill(null);
    g.turn = 'X';
    g.winner = null;
    connections[activeFriendId].send({ type: 'game_reset' });
    renderBoard(activeFriendId);
};

function renderBoard(fid) {
    const g = games[fid];
    if (!g) return;
    caroBoard.innerHTML = '';

    if (g.winner) {
        gameStatus.textContent = g.winner === g.mySymbol ? 'Bạn đã THẮNG! 🎉' : 'Bạn đã thua!';
    } else {
        gameStatus.textContent = g.turn === g.mySymbol
            ? `Lượt của bạn (${g.mySymbol})`
            : `Đang chờ đối thủ (${g.turn})...`;
    }

    g.board.forEach((cellValue, index) => {
        const cell = document.createElement('div');
        cell.className = `cell ${cellValue || ''}`;
        cell.textContent = cellValue || '';
        cell.onclick = () => {
            if (!g.winner && g.turn === g.mySymbol && !cellValue && connections[fid]) {
                g.board[index] = g.mySymbol;
                g.winner = checkWinner(g.board);
                g.turn = g.mySymbol === 'X' ? 'O' : 'X';
                connections[fid].send({ type: 'game_move', index, symbol: g.mySymbol });
                renderBoard(fid);
            }
        };
        caroBoard.appendChild(cell);
    });
}

function checkWinner(board, size = 10, winCount = 5) {
    const directions = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            const player = board[r * size + c];
            if (!player) continue;
            for (const [dr, dc] of directions) {
                let count = 1;
                for (let step = 1; step < winCount; step++) {
                    const nr = r + dr * step;
                    const nc = c + dc * step;
                    if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc] === player) {
                        count++;
                    } else break;
                }
                if (count === winCount) return player;
            }
        }
    }
    return null;
}
