import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
    getAuth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
    getDatabase,
    ref,
    set,
    get,
    push,
    onValue,
    onChildAdded,
    onDisconnect,
    query,
    orderByChild,
    equalTo
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

// THAY CẤU HÌNH FIREBASE CỦA BẠN VÀO ĐÂY
const firebaseConfig = {
    apiKey: "YOUR_API_KEY",
    authDomain: "YOUR_PROJECT.firebaseapp.com",
    databaseURL: "https://YOUR_PROJECT-default-rtdb.firebaseio.com",
    projectId: "YOUR_PROJECT",
    storageBucket: "YOUR_PROJECT.appspot.com",
    messagingSenderId: "YOUR_SENDER_ID",
    appId: "YOUR_APP_ID"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

let isRegisterMode = false;
let currentUid = null;
let myProfile = null;
let activeFriend = null; // { uid, id, name }
let peer = null;
const peerConnections = {};
const games = {};
let messagesUnsub = null;

// DOM
const authScreen = document.getElementById('auth-screen');
const authTitle = document.getElementById('auth-title');
const authSubtitle = document.getElementById('auth-subtitle');
const authName = document.getElementById('auth-name');
const authEmail = document.getElementById('auth-email');
const authPassword = document.getElementById('auth-password');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const switchText = document.getElementById('switch-text');
const switchModeLink = document.getElementById('switch-mode-link');
const authError = document.getElementById('auth-error');

const mainScreen = document.getElementById('main-screen');
const myNameEl = document.getElementById('my-name');
const myIdEl = document.getElementById('my-id');
const copyIdBtn = document.getElementById('copy-id-btn');
const logoutBtn = document.getElementById('logout-btn');
const searchIdInput = document.getElementById('search-id-input');
const addFriendBtn = document.getElementById('add-friend-btn');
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

function getChatRoomId(uid1, uid2) {
    return [uid1, uid2].sort().join('_');
}

// Chuyển đổi Đăng nhập / Đăng ký
switchModeLink.onclick = (e) => {
    e.preventDefault();
    isRegisterMode = !isRegisterMode;
    authError.classList.add('hidden');
    if (isRegisterMode) {
        authTitle.textContent = 'Tạo tài khoản ZaloMini';
        authSubtitle.textContent = 'Đăng ký để nhận mã ID cố định';
        authName.classList.remove('hidden');
        authSubmitBtn.textContent = 'Đăng ký';
        switchText.textContent = 'Đã có tài khoản?';
        switchModeLink.textContent = 'Đăng nhập';
    } else {
        authTitle.textContent = 'Đăng nhập ZaloMini';
        authSubtitle.textContent = 'Dùng tài khoản để giữ ID, bạn bè và tin nhắn';
        authName.classList.add('hidden');
        authSubmitBtn.textContent = 'Đăng nhập';
        switchText.textContent = 'Chưa có tài khoản?';
        switchModeLink.textContent = 'Đăng ký ngay';
    }
};

authSubmitBtn.onclick = async () => {
    const email = authEmail.value.trim();
    const password = authPassword.value;
    const name = authName.value.trim();
    authError.classList.add('hidden');

    if (!email || !password) {
        return showAuthError('Vui lòng nhập đầy đủ email và mật khẩu.');
    }

    try {
        if (isRegisterMode) {
            if (!name) return showAuthError('Vui lòng nhập tên hiển thị.');
            const cred = await createUserWithEmailAndPassword(auth, email, password);
            const publicId = 'ZM-' + Math.floor(100000 + Math.random() * 900000);
            await set(ref(db, `users/${cred.user.uid}`), {
                uid: cred.user.uid,
                publicId,
                name,
                email,
                online: true
            });
        } else {
            await signInWithEmailAndPassword(auth, email, password);
        }
    } catch (err) {
        showAuthError(err.message);
    }
};

function showAuthError(msg) {
    authError.textContent = msg;
    authError.classList.remove('hidden');
}

logoutBtn.onclick = async () => {
    if (currentUid) {
        await set(ref(db, `users/${currentUid}/online`), false);
    }
    if (peer) peer.destroy();
    await signOut(auth);
};

// Theo dõi trạng thái đăng nhập
onAuthStateChanged(auth, async (user) => {
    if (!user) {
        currentUid = null;
        myProfile = null;
        authScreen.classList.remove('hidden');
        mainScreen.classList.add('hidden');
        return;
    }

    currentUid = user.uid;
    const snap = await get(ref(db, `users/${currentUid}`));
    if (!snap.exists()) {
        const publicId = 'ZM-' + Math.floor(100000 + Math.random() * 900000);
        myProfile = { uid: currentUid, publicId, name: user.email.split('@')[0], online: true };
        await set(ref(db, `users/${currentUid}`), myProfile);
    } else {
        myProfile = snap.val();
    }

    const presenceRef = ref(db, `users/${currentUid}/online`);
    await set(presenceRef, true);
    onDisconnect(presenceRef).set(false);

    myNameEl.textContent = myProfile.name;
    myIdEl.textContent = myProfile.publicId;
    authScreen.classList.add('hidden');
    mainScreen.classList.remove('hidden');

    initPeer(myProfile.publicId);
    listenFriends();
});

copyIdBtn.onclick = () => {
    navigator.clipboard.writeText(myProfile.publicId);
    showToast('Đã sao chép ID: ' + myProfile.publicId);
};

// Tìm ID & Kết bạn
addFriendBtn.onclick = async () => {
    const targetPublicId = searchIdInput.value.trim().toUpperCase();
    if (!targetPublicId) return;
    if (targetPublicId === myProfile.publicId) {
        return showStatus('Đây là mã ID của bạn.');
    }

    const q = query(ref(db, 'users'), orderByChild('publicId'), equalTo(targetPublicId));
    const snap = await get(q);
    if (!snap.exists()) {
        return showStatus('Không tìm thấy người dùng với ID này.');
    }

    const targetUid = Object.keys(snap.val())[0];
    const targetUser = snap.val()[targetUid];

    await set(ref(db, `friends/${currentUid}/${targetUid}`), {
        uid: targetUid,
        publicId: targetUser.publicId,
        name: targetUser.name
    });
    await set(ref(db, `friends/${targetUid}/${currentUid}`), {
        uid: currentUid,
        publicId: myProfile.publicId,
        name: myProfile.name
    });

    searchIdInput.value = '';
    showStatus(`Đã kết bạn với ${targetUser.name}!`);
};

function showStatus(text) {
    statusMsg.textContent = text;
    statusMsg.classList.remove('hidden');
    setTimeout(() => statusMsg.classList.add('hidden'), 3000);
}

// Danh sách bạn bè realtime + trạng thái online
function listenFriends() {
    onValue(ref(db, `friends/${currentUid}`), async (snap) => {
        friendsList.innerHTML = '';
        if (!snap.exists()) return;

        const data = snap.val();
        for (const friend of Object.values(data)) {
            const userSnap = await get(ref(db, `users/${friend.uid}/online`));
            const isOnline = userSnap.exists() ? Boolean(userSnap.val()) : false;

            const li = document.createElement('li');
            li.className = `friend-item ${activeFriend?.uid === friend.uid ? 'active' : ''}`;
            li.innerHTML = `
                <div>
                    <strong>${escapeHtml(friend.name)}</strong>
                    <div style="font-size:12px;color:#666">${friend.publicId}</div>
                </div>
                <span class="status-dot ${isOnline ? 'online' : ''}"></span>
            `;
            li.onclick = () => openChat(friend);
            friendsList.appendChild(li);
        }
    });
}

// Mở khung chat & lắng nghe tin nhắn lưu trên Firebase
function openChat(friend) {
    activeFriend = friend;
    emptyState.classList.add('hidden');
    chatContainer.classList.remove('hidden');
    chatFriendName.textContent = `${friend.name} (${friend.publicId})`;
    messagesBox.innerHTML = '';

    const roomId = getChatRoomId(currentUid, friend.uid);
    const msgRef = ref(db, `messages/${roomId}`);

    if (messagesUnsub) messagesUnsub();
    messagesUnsub = onChildAdded(msgRef, (snapshot) => {
        const msg = snapshot.val();
        const div = document.createElement('div');
        div.className = `msg ${msg.fromUid === currentUid ? 'me' : 'other'}`;
        div.innerHTML = `<div>${escapeHtml(msg.text)}</div><div class="time">${msg.time}</div>`;
        messagesBox.appendChild(div);
        messagesBox.scrollTop = messagesBox.scrollHeight;
    });

    if (games[friend.publicId]) {
        gamePanel.classList.remove('hidden');
        renderBoard(friend.publicId);
    } else {
        gamePanel.classList.add('hidden');
    }
}

chatForm.onsubmit = async (e) => {
    e.preventDefault();
    const text = msgInput.value.trim();
    if (!text || !activeFriend) return;

    const roomId = getChatRoomId(currentUid, activeFriend.uid);
    const time = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });

    await push(ref(db, `messages/${roomId}`), {
        fromUid: currentUid,
        text,
        time
    });
    msgInput.value = '';
};

// PeerJS cho game Cờ Caro P2P
function initPeer(publicId) {
    if (peer) peer.destroy();
    peer = new Peer(publicId);

    peer.on('connection', (conn) => {
        setupPeerConn(conn);
    });
}

function getOrConnectPeer(targetPublicId) {
    return new Promise((resolve) => {
        if (peerConnections[targetPublicId]?.open) {
            return resolve(peerConnections[targetPublicId]);
        }
        const conn = peer.connect(targetPublicId);
        setupPeerConn(conn);
        conn.on('open', () => resolve(conn));
    });
}

function setupPeerConn(conn) {
    conn.on('open', () => {
        peerConnections[conn.peer] = conn;
    });

    conn.on('data', (data) => {
        const fid = conn.peer;
        if (data.type === 'game_start') {
            games[fid] = { board: Array(100).fill(null), turn: 'X', mySymbol: 'O', winner: null };
            gamePanel.classList.remove('hidden');
            showToast(`Đối thủ (${fid}) mời chơi Cờ Caro! Bạn cầm O.`);
            renderBoard(fid);
        }
        if (data.type === 'game_move') {
            const g = games[fid];
            if (!g || g.winner) return;
            g.board[data.index] = data.symbol;
            g.winner = checkWinner(g.board);
            g.turn = data.symbol === 'X' ? 'O' : 'X';
            renderBoard(fid);
        }
        if (data.type === 'game_reset') {
            const g = games[fid];
            if (!g) return;
            g.board = Array(100).fill(null);
            g.turn = 'X';
            g.winner = null;
            renderBoard(fid);
        }
    });
}

inviteGameBtn.onclick = async () => {
    if (!activeFriend) return;
    const fid = activeFriend.publicId;
    const conn = await getOrConnectPeer(fid);
    games[fid] = { board: Array(100).fill(null), turn: 'X', mySymbol: 'X', winner: null };
    conn.send({ type: 'game_start' });
    gamePanel.classList.remove('hidden');
    renderBoard(fid);
};

resetGameBtn.onclick = async () => {
    if (!activeFriend) return;
    const fid = activeFriend.publicId;
    const conn = await getOrConnectPeer(fid);
    games[fid] = { board: Array(100).fill(null), turn: 'X', mySymbol: games[fid]?.mySymbol || 'X', winner: null };
    conn.send({ type: 'game_reset' });
    renderBoard(fid);
};

function renderBoard(fid) {
    const g = games[fid];
    if (!g) return;
    caroBoard.innerHTML = '';

    if (g.winner) {
        gameStatus.textContent = g.winner === g.mySymbol ? 'Bạn đã THẮNG! 🎉' : 'Bạn đã thua!';
    } else {
        gameStatus.textContent = g.turn === g.mySymbol ? `Lượt của bạn (${g.mySymbol})` : `Đang chờ (${g.turn})...`;
    }

    g.board.forEach((cellValue, index) => {
        const cell = document.createElement('div');
        cell.className = `cell ${cellValue || ''}`;
        cell.textContent = cellValue || '';
        cell.onclick = async () => {
            if (!g.winner && g.turn === g.mySymbol && !cellValue) {
                g.board[index] = g.mySymbol;
                g.winner = checkWinner(g.board);
                g.turn = g.mySymbol === 'X' ? 'O' : 'X';
                const conn = await getOrConnectPeer(fid);
                conn.send({ type: 'game_move', index, symbol: g.mySymbol });
                renderBoard(fid);
            }
        };
        caroBoard.appendChild(cell);
    });
}

function checkWinner(board, size = 10, winCount = 5) {
    const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            const p = board[r * size + c];
            if (!p) continue;
            for (const [dr, dc] of dirs) {
                let cnt = 1;
                for (let s = 1; s < winCount; s++) {
                    const nr = r + dr * s;
                    const nc = c + dc * s;
                    if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr * size + nc] === p) cnt++;
                    else break;
                }
                if (cnt === winCount) return p;
            }
        }
    }
    return null;
}

function escapeHtml(text) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
    return String(text).replace(/[&<>"']/g, m => map[m]);
}
