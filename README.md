# SyncMeet 🚀

SyncMeet is a full-stack, real-time communication web application that enables users to collaborate seamlessly through video conferencing, real-time messaging, file sharing, and an interactive collaborative whiteboard.

## Features ✨

- **User Authentication:** Secure login and registration using MySQL and `bcrypt`.
- **Real-Time Video Conferencing:** Built with WebRTC and Socket.io for low-latency peer-to-peer video and audio streaming.
- **Screen Sharing:** Share your screen with all participants in the room with a single click.
- **Interactive Whiteboard:**
  - Real-time collaborative drawing synchronization.
  - Brush size adjustment and color picker.
  - Eraser tool.
  - Text tool with font family selection (Arial, Courier New, Georgia, Times New Roman, Verdana).
  - Save the whiteboard as a PNG image.
  - Clear board functionality for all users.
- **Real-Time Group Chat:** Send text messages to everyone in the room. Chat history is saved in the database.
- **File Sharing:** Upload and share files up to 50MB with room participants.
- **Invite Links:** easily share direct links to your room. Users who aren't logged in will be seamlessly redirected to the room after logging in.

## Technologies Used 🛠️

- **Frontend:** HTML5, CSS3 (Vanilla), JavaScript, FontAwesome (Icons)
- **Backend:** Node.js, Express.js
- **Real-Time Communication:** Socket.io (Signaling & Text/Data Sync), WebRTC (Media Streams)
- **Database:** MySQL
- **File Uploads:** Multer

## Prerequisites 📋

Before you begin, ensure you have met the following requirements:
- **Node.js** (v14 or higher)
- **MySQL Server** installed and running on your local machine.

## Installation & Setup ⚙️

1. **Clone the repository** (if applicable) or navigate to the project directory:
   ```bash
   cd "Video Conference App"
   ```

2. **Install Dependencies:**
   ```bash
   npm install
   ```

3. **Database Configuration:**
   Ensure your local MySQL server is running. The application is configured to connect with the following default credentials in `server/db.js`:
   - **Host:** `localhost`
   - **User:** `root`
   - **Password:** `your_password_here`
   
   *Note: Update the password in `server/db.js` to match your local MySQL credentials before starting.*
   The application will automatically create the `rtc_app` database and the necessary tables (`users`, `rooms`, `messages`) on startup.

4. **Start the Development Server:**
   ```bash
   npm start
   ```
   *(Alternatively, use `npm run dev` if you have `nodemon` installed globally).*

5. **Access the Application:**
   Open your web browser and navigate to:
   ```
   http://localhost:3000
   ```

## Usage 💡

1. **Register an Account:** Start by creating a new account on the landing page.
2. **Create or Join a Room:** Enter a custom room name (e.g., `daily-standup`) or leave it blank to generate a random room ID.
3. **Invite Others:** Once inside a room, click the **Copy Link** button next to the Room ID in the sidebar to share the link with colleagues.
4. **Collaborate:** Turn on your camera/microphone, share your screen, send files in the chat, or open the whiteboard to start drawing and typing together!

## License 📄

This project is licensed under the ISC License.
