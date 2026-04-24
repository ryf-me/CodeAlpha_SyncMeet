const socket = io('/');
window.socket = socket; // Expose globally for whiteboard.js

let localStream;
let displayStream;
let peers = {}; // SocketId -> RTCPeerConnection
const configuration = {
    'iceServers': [{'urls': 'stun:stun.l.google.com:19302'}]
};

// Check Auth Status on load
window.addEventListener('load', async () => {
    try {
        const res = await fetch('/me');
        const data = await res.json();
        
        if (data.loggedIn) {
            setupLoggedInState(data.username);
        } else {
            // If on room.html and not logged in, redirect
            if (window.location.pathname.includes('room.html')) {
                const urlParams = new URLSearchParams(window.location.search);
                const roomId = urlParams.get('room');
                if (roomId) {
                    window.location.href = `/?room=${roomId}`;
                } else {
                    window.location.href = '/';
                }
            }
        }
    } catch (e) {
        console.error("Auth check failed", e);
    }
});

// Setup UI after login
function setupLoggedInState(username) {
    if (document.getElementById('auth-section')) {
        document.getElementById('auth-section').classList.add('hidden');
        document.getElementById('join-section').classList.remove('hidden');
        document.getElementById('welcome-username').textContent = username;

        // Auto-join if room param is present
        const urlParams = new URLSearchParams(window.location.search);
        const roomId = urlParams.get('room');
        if (roomId) {
            window.location.href = `/room.html?room=${roomId}`;
            return;
        }
    }
    
    // If on room.html, initialize room
    if (window.location.pathname.includes('room.html')) {
        const urlParams = new URLSearchParams(window.location.search);
        const roomId = urlParams.get('room');
        if (roomId) {
            document.getElementById('current-room-id').textContent = roomId;
            initRoom(roomId);
        }
    }
}

// --- Auth Forms ---
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const errMsg = document.getElementById('error-message');

if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('login-username').value;
        const password = document.getElementById('login-password').value;
        
        try {
            const res = await fetch('/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            const data = await res.json();
            
            if (res.ok) {
                setupLoggedInState(data.username);
            } else {
                errMsg.textContent = data.error;
            }
        } catch (e) {
            errMsg.textContent = "Connection error";
        }
    });
}

if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('reg-username').value;
        const email = document.getElementById('reg-email').value;
        const password = document.getElementById('reg-password').value;
        
        try {
            const res = await fetch('/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, email, password })
            });
            const data = await res.json();
            
            if (res.ok) {
                errMsg.style.color = "var(--success)";
                errMsg.textContent = data.message;
                setTimeout(() => window.switchTab('login'), 1500);
            } else {
                errMsg.style.color = "var(--danger)";
                errMsg.textContent = data.error;
            }
        } catch (e) {
            errMsg.style.color = "var(--danger)";
            errMsg.textContent = "Connection error";
        }
    });
}

const joinBtn = document.getElementById('join-btn');
if (joinBtn) {
    joinBtn.addEventListener('click', () => {
        const roomId = document.getElementById('room-id').value.trim() || 'default-room';
        window.location.href = `/room.html?room=${roomId}`;
    });
}

const logoutBtn = document.getElementById('logout-btn');
if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
        await fetch('/logout', { method: 'POST' });
        window.location.reload();
    });
}

// --- Room Logic ---
async function initRoom(roomId) {
    try {
        localStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        const localVideo = document.getElementById('local-video');
        localVideo.srcObject = localStream;
        
        socket.emit('join-room', roomId);
        
        // Fetch message history
        fetch(`/messages/${roomId}`)
            .then(res => res.json())
            .then(data => {
                if(Array.isArray(data)) {
                    data.forEach(msg => {
                        appendMessage(msg.username, msg.message, msg.username === document.getElementById('welcome-username')?.textContent);
                    });
                }
            });

    } catch (e) {
        console.error("Failed to get media", e);
        alert("Microphone/Camera access required.");
    }
}

// Socket Events
socket.on('user-connected', async (data) => {
    // New user joined, we create offer
    const peerConnection = createPeerConnection(data.userId, data.username);
    peers[data.userId] = peerConnection;

    const offer = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offer);
    
    socket.emit('offer', { target: data.userId, sdp: peerConnection.localDescription });
});

socket.on('offer', async (data) => {
    // We received an offer, we answer
    const peerConnection = createPeerConnection(data.callerId, data.callerName);
    peers[data.callerId] = peerConnection;

    await peerConnection.setRemoteDescription(new RTCSessionDescription(data.sdp));
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);

    socket.emit('answer', { target: data.callerId, sdp: peerConnection.localDescription });
});

socket.on('answer', async (data) => {
    const peerConnection = peers[data.answererId];
    if (peerConnection) {
        await peerConnection.setRemoteDescription(new RTCSessionDescription(data.sdp));
    }
});

socket.on('ice-candidate', async (data) => {
    const peerConnection = peers[data.candidateId];
    if (peerConnection) {
        try {
            await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
        } catch (e) {
            console.error('Error adding received ice candidate', e);
        }
    }
});

socket.on('user-disconnected', (userId) => {
    if (peers[userId]) {
        peers[userId].close();
        delete peers[userId];
    }
    const videoEl = document.getElementById(`video-${userId}`);
    if (videoEl) {
        videoEl.parentElement.remove();
    }
});

function createPeerConnection(userId, username) {
    const pc = new RTCPeerConnection(configuration);

    localStream.getTracks().forEach(track => {
        pc.addTrack(track, localStream);
    });

    pc.onicecandidate = (event) => {
        if (event.candidate) {
            socket.emit('ice-candidate', { target: userId, candidate: event.candidate });
        }
    };

    pc.ontrack = (event) => {
        addRemoteVideo(userId, event.streams[0], username);
    };

    return pc;
}

function addRemoteVideo(userId, stream, username) {
    let videoContainer = document.getElementById(`container-${userId}`);
    if (!videoContainer) {
        videoContainer = document.createElement('div');
        videoContainer.className = 'video-container';
        videoContainer.id = `container-${userId}`;
        
        const video = document.createElement('video');
        video.id = `video-${userId}`;
        video.autoplay = true;
        video.playsInline = true;
        
        const label = document.createElement('div');
        label.className = 'video-label';
        label.textContent = username || 'User';

        videoContainer.appendChild(video);
        videoContainer.appendChild(label);
        document.getElementById('video-grid').appendChild(videoContainer);
    }
    const videoEl = document.getElementById(`video-${userId}`);
    if (videoEl.srcObject !== stream) {
        videoEl.srcObject = stream;
    }
}

// --- Controls ---
const toggleVideoBtn = document.getElementById('toggle-video');
const toggleAudioBtn = document.getElementById('toggle-audio');
const shareScreenBtn = document.getElementById('share-screen');
const toggleWhiteboardBtn = document.getElementById('toggle-whiteboard');
const leaveBtn = document.getElementById('leave-room');

if (toggleVideoBtn) {
    toggleVideoBtn.addEventListener('click', () => {
        const videoTrack = localStream.getVideoTracks()[0];
        if (videoTrack) {
            videoTrack.enabled = !videoTrack.enabled;
            toggleVideoBtn.classList.toggle('danger', !videoTrack.enabled);
            toggleVideoBtn.innerHTML = videoTrack.enabled ? '<i class="fas fa-video"></i>' : '<i class="fas fa-video-slash"></i>';
        }
    });
}

if (toggleAudioBtn) {
    toggleAudioBtn.addEventListener('click', () => {
        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = !audioTrack.enabled;
            toggleAudioBtn.classList.toggle('danger', !audioTrack.enabled);
            toggleAudioBtn.innerHTML = audioTrack.enabled ? '<i class="fas fa-microphone"></i>' : '<i class="fas fa-microphone-slash"></i>';
        }
    });
}

if (leaveBtn) {
    leaveBtn.addEventListener('click', () => {
        window.location.href = '/';
    });
}

const copyLinkBtn = document.getElementById('copy-link-btn');
if (copyLinkBtn) {
    copyLinkBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(window.location.href).then(() => {
            alert('Invite link copied to clipboard!');
        }).catch(() => {
            alert('Failed to copy link. Please copy it from the address bar.');
        });
    });
}

if (toggleWhiteboardBtn) {
    toggleWhiteboardBtn.addEventListener('click', () => {
        const wb = document.getElementById('whiteboard-wrapper');
        const grid = document.getElementById('video-grid');
        
        const isActive = wb.classList.contains('active');
        if (isActive) {
            wb.classList.remove('active');
            grid.style.display = 'grid';
            toggleWhiteboardBtn.classList.remove('active');
        } else {
            wb.classList.add('active');
            grid.style.display = 'none';
            toggleWhiteboardBtn.classList.add('active');
            // Trigger resize to fix canvas size
            window.dispatchEvent(new Event('resize'));
        }
    });
}

if (shareScreenBtn) {
    shareScreenBtn.addEventListener('click', async () => {
        if (!displayStream) {
            try {
                displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
                const videoTrack = displayStream.getVideoTracks()[0];
                
                // Replace track for all peers
                for (let peerId in peers) {
                    const sender = peers[peerId].getSenders().find(s => s.track.kind === 'video');
                    if (sender) {
                        sender.replaceTrack(videoTrack);
                    }
                }
                
                // Local preview
                document.getElementById('local-video').srcObject = displayStream;
                shareScreenBtn.classList.add('active');

                // Listen for stop sharing from browser UI
                videoTrack.onended = stopScreenShare;

            } catch (e) {
                console.error("Screen share error", e);
            }
        } else {
            stopScreenShare();
        }
    });
}

function stopScreenShare() {
    if (displayStream) {
        displayStream.getTracks().forEach(t => t.stop());
        displayStream = null;
    }
    
    const videoTrack = localStream.getVideoTracks()[0];
    
    for (let peerId in peers) {
        const sender = peers[peerId].getSenders().find(s => s.track.kind === 'video');
        if (sender && videoTrack) {
            sender.replaceTrack(videoTrack);
        }
    }
    
    document.getElementById('local-video').srcObject = localStream;
    if(shareScreenBtn) shareScreenBtn.classList.remove('active');
}

// --- Chat ---
const chatInput = document.getElementById('chat-input-text');
const sendMsgBtn = document.getElementById('send-msg-btn');
const chatMessages = document.getElementById('chat-messages');

function appendMessage(username, text, isSelf) {
    const msgDiv = document.createElement('div');
    msgDiv.className = `message ${isSelf ? 'self' : ''}`;
    msgDiv.innerHTML = `<div class="message-sender">${username}</div>${text}`;
    chatMessages.appendChild(msgDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

if (sendMsgBtn && chatInput) {
    const sendMsg = () => {
        const text = chatInput.value.trim();
        if (text) {
            socket.emit('chat-message', text);
            chatInput.value = '';
        }
    };
    sendMsgBtn.addEventListener('click', sendMsg);
    chatInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') sendMsg();
    });
}

socket.on('chat-message', (data) => {
    // We get our own message back from the server to ensure ordering
    const isSelf = data.userId === socket.id;
    appendMessage(data.username, data.message, isSelf);
});


// --- File Share ---
const fileForm = document.getElementById('file-upload-form');
const fileInput = document.getElementById('file-input');
const fileList = document.getElementById('file-list');
const uploadStatus = document.getElementById('upload-status');

if (fileForm) {
    fileForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (fileInput.files.length === 0) return;

        const file = fileInput.files[0];
        const formData = new FormData();
        formData.append('file', file);

        uploadStatus.textContent = "Uploading...";

        try {
            const res = await fetch('/upload', {
                method: 'POST',
                body: formData
            });
            const data = await res.json();
            if (res.ok) {
                uploadStatus.textContent = "Upload successful!";
                setTimeout(() => uploadStatus.textContent = "", 2000);
                socket.emit('file-shared', { url: data.url, filename: data.filename });
                fileInput.value = "";
            } else {
                uploadStatus.textContent = data.error || "Upload failed.";
            }
        } catch (e) {
            uploadStatus.textContent = "Error uploading file.";
        }
    });
}

socket.on('file-shared', (data) => {
    const item = document.createElement('div');
    item.className = 'file-item';
    item.innerHTML = `
        <span>${data.username} shared:</span>
        <a href="${data.url}" target="_blank" download>${data.filename}</a>
    `;
    fileList.appendChild(item);
    fileList.scrollTop = fileList.scrollHeight;
});

// --- Whiteboard Events ---
socket.on('draw', (data) => {
    if (window.whiteboard && window.whiteboard.onRemoteDraw) {
        window.whiteboard.onRemoteDraw(data);
    }
});

socket.on('clear-board', () => {
    if (window.whiteboard && window.whiteboard.onRemoteClear) {
        window.whiteboard.onRemoteClear();
    }
});
