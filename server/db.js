const mysql = require('mysql2/promise');

const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'your_password_here'
};

let pool;

async function initDB() {
    try {
        // First connect without database to create it if not exists
        const connection = await mysql.createConnection(dbConfig);
        await connection.query("CREATE DATABASE IF NOT EXISTS rtc_app");
        await connection.end();

        // Connect to the actual database
        pool = mysql.createPool({
            ...dbConfig,
            database: 'rtc_app',
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0
        });

        // Create Tables
        const createUsersTable = `
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                username VARCHAR(50) NOT NULL UNIQUE,
                email VARCHAR(100) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `;

        const createRoomsTable = `
            CREATE TABLE IF NOT EXISTS rooms (
                id INT AUTO_INCREMENT PRIMARY KEY,
                room_id VARCHAR(100) NOT NULL UNIQUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `;

        const createMessagesTable = `
            CREATE TABLE IF NOT EXISTS messages (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                room_id VARCHAR(100) NOT NULL,
                message TEXT NOT NULL,
                timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
        `;

        await pool.query(createUsersTable);
        await pool.query(createRoomsTable);
        await pool.query(createMessagesTable);

        console.log("Database initialized successfully.");
    } catch (err) {
        console.error("Database initialization failed:", err);
    }
}

function getPool() {
    if (!pool) {
        throw new Error("Database not initialized yet.");
    }
    return pool;
}

module.exports = { initDB, getPool };
