const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const session = require('express-session');
const bcrypt = require('bcrypt');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { initDB, getPool } = require('./db');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    maxHttpBufferSize: 1e8 // Allow larger buffers for some socket events if needed
});

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/uploads', express.static(uploadsDir));

// Session Setup
const sessionMiddleware = session({
    secret: 'rtc_app_super_secret_key',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false, maxAge: 1000 * 60 * 60 * 24 } // 1 day
});
app.use(sessionMiddleware);

// Share session with socket.io
io.use((socket, next) => {
    sessionMiddleware(socket.request, socket.request.res || {}, next);
});

// Multer setup for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadsDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});
const upload = multer({ 
    storage: storage,
    limits: { fileSize: 50 * 1024 * 1024 } // 50MB limit
});

// Init DB
initDB();

// --- Auth Routes ---

app.post('/register', async (req, res) => {
    const { username, email, password } = req.body;
    if (!username || !email || !password) {
        return res.status(400).json({ error: 'All fields are required.' });
    }

    try {
        const pool = getPool();
        const hashedPassword = await bcrypt.hash(password, 10);
        await pool.query(
            'INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
            [username, email, hashedPassword]
        );
        res.json({ message: 'Registration successful. Please login.' });
    } catch (err) {
        console.error("Register error:", err);
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ error: 'Username or email already exists.' });
        }
        res.status(500).json({ error: 'Internal server error.' });
    }
});

app.post('/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password required.' });
    }

    try {
        const pool = getPool();
        const [rows] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);
        
        if (rows.length === 0) {
            return res.status(401).json({ error: 'Invalid credentials.' });
        }

        const user = rows[0];
        const match = await bcrypt.compare(password, user.password);

        if (!match) {
            return res.status(401).json({ error: 'Invalid credentials.' });
        }

        req.session.userId = user.id;
        req.session.username = user.username;
        res.json({ message: 'Login successful', username: user.username });
    } catch (err) {
        console.error("Login error:", err);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

app.post('/logout', (req, res) => {
    req.session.destroy();
    res.json({ message: 'Logged out.' });
});

app.get('/me', (req, res) => {
    if (req.session.userId) {
        res.json({ loggedIn: true, username: req.session.username, userId: req.session.userId });
    } else {
        res.json({ loggedIn: false });
    }
});

// --- File Upload Route ---
app.post('/upload', upload.single('file'), (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded.' });
    }

    const fileUrl = `/uploads/${req.file.filename}`;
    res.json({ url: fileUrl, filename: req.file.originalname, size: req.file.size });
});

app.get('/messages/:room_id', async (req, res) => {
    const { room_id } = req.params;
    try {
        const pool = getPool();
        const [rows] = await pool.query(`
            SELECT m.id, m.message, m.timestamp, u.username
            FROM messages m
            JOIN users u ON m.user_id = u.id
            WHERE m.room_id = ?
            ORDER BY m.timestamp ASC
        `, [room_id]);
        res.json(rows);
    } catch (err) {
        console.error("Fetch messages error:", err);
        res.status(500).json({ error: 'Internal server error.' });
    }
});


// --- Socket.io ---

io.on('connection', (socket) => {
    const session = socket.request.session;
    let currentRoom = null;
    let currentUser = session ? session.username : null;

    socket.on('join-room', (roomId) => {
        if (!currentUser) return; // Must be logged in

        currentRoom = roomId;
        socket.join(roomId);
        console.log(`${currentUser} (${socket.id}) joined room ${roomId}`);
        
        // Notify others in the room
        socket.to(roomId).emit('user-connected', { userId: socket.id, username: currentUser });
    });

    // WebRTC Signaling
    socket.on('offer', (payload) => {
        io.to(payload.target).emit('offer', {
            callerId: socket.id,
            callerName: currentUser,
            sdp: payload.sdp
        });
    });

    socket.on('answer', (payload) => {
        io.to(payload.target).emit('answer', {
            answererId: socket.id,
            sdp: payload.sdp
        });
    });

    socket.on('ice-candidate', (payload) => {
        io.to(payload.target).emit('ice-candidate', {
            candidateId: socket.id,
            candidate: payload.candidate
        });
    });

    // Chat Message
    socket.on('chat-message', async (msg) => {
        if (currentRoom && currentUser) {
            const messageData = {
                userId: socket.id,
                username: currentUser,
                message: msg,
                timestamp: new Date()
            };
            
            io.to(currentRoom).emit('chat-message', messageData);

            // Save to database
            try {
                const pool = getPool();
                await pool.query(
                    'INSERT INTO messages (user_id, room_id, message) VALUES (?, ?, ?)',
                    [session.userId, currentRoom, msg]
                );
            } catch (e) {
                console.error("Error saving message:", e);
            }
        }
    });

    // File Sharing
    socket.on('file-shared', (fileData) => {
        if (currentRoom) {
            io.to(currentRoom).emit('file-shared', {
                ...fileData,
                username: currentUser
            });
        }
    });

    // Whiteboard Sync
    socket.on('draw', (drawData) => {
        if (currentRoom) {
            socket.to(currentRoom).emit('draw', drawData);
        }
    });

    socket.on('clear-board', () => {
        if (currentRoom) {
            io.to(currentRoom).emit('clear-board');
        }
    });

    socket.on('disconnect', () => {
        console.log(`${currentUser || 'Unknown'} (${socket.id}) disconnected`);
        if (currentRoom) {
            socket.to(currentRoom).emit('user-disconnected', socket.id);
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server listening on port ${PORT}`);
});
