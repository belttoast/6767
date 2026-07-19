require('dotenv').config();
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const path = require('path');
const bcrypt = require('bcryptjs');
const MongoDatabase = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'whatsupdanger_user_secret_' + Math.random().toString(36).substring(2);
const ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET || 'whatsupdanger_admin_secret_' + Math.random().toString(36).substring(2);

// Initialize Database
const db = new MongoDatabase();
const DEFAULT_ADMIN_USER = 'belttoast';
const DEFAULT_ADMIN_PASS = '6767';

// Middleware
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(cookieParser());
app.get('/login.html', (req, res) => {
    res.redirect(301, '/');
});
app.use(express.static(path.join(__dirname, 'public')));

// Authentication Middlewares
const authenticateUser = (req, res, next) => {
    const token = req.cookies.token;
    if (!token) {
        return res.status(401).json({ success: false, message: 'Unauthorized. Please log in.' });
    }
    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (err) {
        res.clearCookie('token');
        return res.status(401).json({ success: false, message: 'Invalid session. Please log in.' });
    }
};

const authenticateAdmin = (req, res, next) => {
    const token = req.cookies.admin_token;
    if (!token) {
        return res.status(401).json({ success: false, message: 'Unauthorized admin access.' });
    }
    try {
        const decoded = jwt.verify(token, ADMIN_JWT_SECRET);
        req.admin = decoded;
        next();
    } catch (err) {
        res.clearCookie('admin_token');
        return res.status(401).json({ success: false, message: 'Invalid admin session.' });
    }
};

const authenticateUserOrAdmin = (req, res, next) => {
    const token = req.cookies.token;
    const adminToken = req.cookies.admin_token;
    
    if (adminToken) {
        try {
            const decoded = jwt.verify(adminToken, ADMIN_JWT_SECRET);
            req.sessionUser = { username: decoded.username, role: 'admin' };
            return next();
        } catch(err) {
            res.clearCookie('admin_token', { path: '/' });
        }
    }
    
    if (token) {
        try {
            const decoded = jwt.verify(token, JWT_SECRET);
            req.sessionUser = { id: decoded.id, username: decoded.username, role: 'user' };
            return next();
        } catch(err) {
            res.clearCookie('token', { path: '/' });
        }
    }
    
    return res.status(401).json({ success: false, message: 'Unauthorized. Please log in.' });
};

// API Endpoints

// 1. Get Me (Check current session status)
app.get('/api/me', async (req, res) => {
    const token = req.cookies.token;
    const adminToken = req.cookies.admin_token;

    if (adminToken) {
        try {
            const decoded = jwt.verify(adminToken, ADMIN_JWT_SECRET);
            return res.json({
                loggedIn: true,
                role: 'admin',
                user: { username: decoded.username }
            });
        } catch (err) {
            res.clearCookie('admin_token');
        }
    }

    if (token) {
        try {
            const decoded = jwt.verify(token, JWT_SECRET);
            const user = await db.getUserById(decoded.id);
            if (user) {
                return res.json({
                    loggedIn: true,
                    role: 'user',
                    user: {
                        id: user.id,
                        username: user.username,
                        status: user.status,
                        profilePic: user.profilePic || null,
                        enableBg: !!user.enableBg,
                        bgImage: user.bgImage || null
                    }
                });
            } else {
                res.clearCookie('token');
            }
        } catch (err) {
            res.clearCookie('token');
        }
    }

    return res.json({ loggedIn: false });
});

// 2. User Register
app.post('/api/register', async (req, res) => {
    const { username, password } = req.body; // password is the PIN here
    if (!username || !password) {
        return res.status(400).json({ success: false, message: 'All fields are required' });
    }

    try {
        // Validation
        if (username.length < 3) {
            return res.status(400).json({ success: false, message: 'Username must be at least 3 characters long' });
        }
        
        // PIN must be 4 to 6 digits
        const pinRegex = /^\d{4,6}$/;
        if (!pinRegex.test(password)) {
            return res.status(400).json({ success: false, message: 'PIN must be between 4 and 6 numeric digits long' });
        }

        const existingUser = await db.getUserByUsername(username);
        if (existingUser) {
            return res.status(400).json({ success: false, message: 'Username already taken' });
        }

        const settings = await db.getSettings();
        const initialStatus = settings.autoApprove ? 'approved' : 'pending';
        const newUser = await db.addUser(username, password, initialStatus);
        
        let message = 'Registration successful! Your account is pending admin approval.';
        if (initialStatus === 'approved') {
            message = 'Registration successful! Your account is approved automatically. You can log in now.';
        }

        return res.status(201).json({
            success: true,
            message: message,
            user: { id: newUser.id, username: newUser.username, status: newUser.status }
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 3. User Login
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ success: false, message: 'Username and password are required' });
    }

    try {
        const user = await db.getUserByUsername(username);
        if (!user) {
            return res.status(401).json({ success: false, message: 'Invalid username or password' });
        }

        const match = await bcrypt.compare(password, user.passwordHash);
        if (!match) {
            return res.status(401).json({ success: false, message: 'Invalid username or password' });
        }

        // Check approval status
        if (user.status === 'pending') {
            return res.status(403).json({
                success: false,
                status: 'pending',
                message: 'Your registration is still pending approval by the admin. Please try again later.'
            });
        }

        if (user.status === 'rejected') {
            return res.status(403).json({
                success: false,
                status: 'rejected',
                message: 'Your account registration was rejected by the admin.'
            });
        }

        // Generate User Token
        const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '24h' });
        res.cookie('token', token, { httpOnly: true, secure: false, path: '/', maxAge: 24 * 60 * 60 * 1000 }); // secure: false for localhost

        return res.json({
            success: true,
            message: 'Login successful',
            user: { id: user.id, username: user.username, status: user.status }
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 4. Admin Login
app.post('/api/admin/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ success: false, message: 'Admin username and password are required' });
    }

    try {
        const admin = await db.getAdmin();
        if (username !== admin.username) {
            return res.status(401).json({ success: false, message: 'Invalid admin credentials' });
        }

        const match = await bcrypt.compare(password, admin.passwordHash);
        if (!match) {
            return res.status(401).json({ success: false, message: 'Invalid admin credentials' });
        }

        // Generate Admin Token
        const adminToken = jwt.sign({ username: admin.username, role: 'admin' }, ADMIN_JWT_SECRET, { expiresIn: '12h' });
        res.cookie('admin_token', adminToken, { httpOnly: true, secure: false, path: '/', maxAge: 12 * 60 * 60 * 1000 });

        return res.json({
            success: true,
            message: 'Admin login successful'
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 5. Log Out (both User and Admin)
app.post('/api/logout', (req, res) => {
    res.clearCookie('token', { path: '/' });
    res.clearCookie('admin_token', { path: '/' });
    return res.json({ success: true, message: 'Logged out successfully' });
});

// 6. Admin: Get all users
app.get('/api/admin/users', authenticateAdmin, async (req, res) => {
    try {
        const users = await db.getUsers();
        const sanitizedUsers = users.map(u => ({
            id: u.id,
            username: u.username,
            status: u.status,
            createdAt: u.createdAt,
            profilePic: u.profilePic || null
        }));
        return res.json({ success: true, users: sanitizedUsers });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 7. Admin: Update user status (approve / reject)
app.post('/api/admin/status', authenticateAdmin, async (req, res) => {
    const { userId, status } = req.body;
    if (!userId || !status) {
        return res.status(400).json({ success: false, message: 'User ID and status are required' });
    }

    try {
        const updatedUser = await db.updateUserStatus(userId, status);
        return res.json({
            success: true,
            message: `User successfully ${status}.`,
            user: { id: updatedUser.id, username: updatedUser.username, status: updatedUser.status }
        });
    } catch (err) {
        console.error(err);
        return res.status(404).json({ success: false, message: err.message });
    }
});

// 8. Admin: Delete user
app.post('/api/admin/delete', authenticateAdmin, async (req, res) => {
    const { userId } = req.body;
    if (!userId) {
        return res.status(400).json({ success: false, message: 'User ID is required' });
    }

    try {
        const deletedUser = await db.deleteUser(userId);
        return res.json({
            success: true,
            message: `User '${deletedUser.username}' successfully deleted.`,
            user: { id: deletedUser.id }
        });
    } catch (err) {
        console.error(err);
        return res.status(404).json({ success: false, message: err.message });
    }
});

// 8.5 Live Announcement SSE Stream Registry
let sseClients = [];

const broadcast = (payload) => {
    const data = JSON.stringify(payload);
    sseClients.forEach(client => {
        try {
            client.write(`data: ${data}\n\n`);
        } catch (e) {
            console.error('Error writing to client:', e);
        }
    });
};

const notifyAnnouncement = async (ann) => {
    let profilePic = null;
    if (ann && ann.username) {
        try {
            const poster = await db.getUserByUsername(ann.username);
            profilePic = poster ? (poster.profilePic || null) : null;
        } catch (e) {
            console.error(e);
        }
    }
    broadcast({ type: 'announcement', announcement: { ...ann, profilePic } });
};

const notifyEstimates = async () => {
    try {
        const estimates = await db.getEstimates();
        const nextClearStr = await db.getEstimatesNextClear();
        const secondsLeft = Math.max(0, Math.ceil((new Date(nextClearStr).getTime() - Date.now()) / 1000));
        broadcast({ type: 'estimates', estimates, secondsLeft });
    } catch (e) {
        console.error('Error in notifyEstimates:', e);
    }
};

const notifyFreeForAll = async () => {
    try {
        const messages = await db.getFreeForAll();
        const nextClearStr = await db.getFreeForAllNextClear();
        const secondsLeft = Math.max(0, Math.ceil((new Date(nextClearStr).getTime() - Date.now()) / 1000));
        broadcast({ type: 'freeForAll', messages, secondsLeft });
    } catch (e) {
        console.error('Error in notifyFreeForAll:', e);
    }
};

// 9. Get Announcement (both User and Admin)
app.get('/api/announcements', authenticateUserOrAdmin, async (req, res) => {
    try {
        const announcement = await db.getAnnouncement();
        let profilePic = null;
        if (announcement && announcement.username) {
            const poster = await db.getUserByUsername(announcement.username);
            profilePic = poster ? (poster.profilePic || null) : null;
        }
        return res.json({
            success: true,
            announcement: {
                ...announcement,
                profilePic
            }
        });
    } catch(err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 9.5 Get Announcement Real-Time Stream (both User and Admin)
app.get('/api/announcements/stream', authenticateUserOrAdmin, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    sseClients.push(res);

    // Stream initial state immediately on connect
    Promise.all([
        db.getAnnouncement(),
        db.getEstimates(),
        db.getEstimatesNextClear(),
        db.getFreeForAll(),
        db.getFreeForAllNextClear()
    ]).then(async ([ann, estimates, nextClearStr, freeForAll, ffaNextClearStr]) => {
        let profilePic = null;
        if (ann && ann.username) {
            const poster = await db.getUserByUsername(ann.username);
            profilePic = poster ? (poster.profilePic || null) : null;
        }
        
        const secondsLeft = Math.max(0, Math.ceil((new Date(nextClearStr).getTime() - Date.now()) / 1000));
        const ffaSecondsLeft = Math.max(0, Math.ceil((new Date(ffaNextClearStr).getTime() - Date.now()) / 1000));
        
        res.write(`data: ${JSON.stringify({ 
            type: 'init', 
            announcement: { ...ann, profilePic },
            estimates,
            secondsLeft,
            freeForAll,
            ffaSecondsLeft
        })}\n\n`);
    }).catch(err => {
        console.error('Error sending initial SSE payload:', err);
    });

    req.on('close', () => {
        sseClients = sseClients.filter(c => c !== res);
    });
});

// 10. Update Announcement (both User and Admin)
app.post('/api/announcements', authenticateUserOrAdmin, async (req, res) => {
    const { content } = req.body;
    if (!content || !content.trim()) {
        return res.status(400).json({ success: false, message: 'Announcement content cannot be empty' });
    }
    
    if (content.length > 500) {
        return res.status(400).json({ success: false, message: 'Announcement must be under 500 characters' });
    }
    
    try {
        let verifiedBgImage = null;
        
        // If regular user, verify they are approved
        if (req.sessionUser.role === 'user') {
            const user = await db.getUserById(req.sessionUser.id);
            if (!user || user.status !== 'approved') {
                return res.status(403).json({ success: false, message: 'Your account is not approved to post announcements' });
            }
            if (user.enableBg && user.bgImage) {
                verifiedBgImage = user.bgImage;
            }
        }
        
        const updatedAnnouncement = await db.updateAnnouncement(req.sessionUser.username, content.trim(), verifiedBgImage);
        
        // Notify all clients in real-time
        notifyAnnouncement(updatedAnnouncement);
        
        return res.status(200).json({ success: true, announcement: updatedAnnouncement });
    } catch(err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 11. Admin: Clear Announcement (Admin only)
app.post('/api/admin/announcements/delete', authenticateAdmin, async (req, res) => {
    try {
        const cleared = await db.clearAnnouncement();
        
        // Notify all clients in real-time
        notifyAnnouncement(cleared);
        
        return res.json({ success: true, message: 'Announcement cleared successfully', announcement: cleared });
    } catch(err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 12. Admin: Get Settings (Admin only)
app.get('/api/admin/settings', authenticateAdmin, async (req, res) => {
    try {
        const settings = await db.getSettings();
        return res.json({ success: true, settings });
    } catch(err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 13. Admin: Update Settings (Admin only)
app.post('/api/admin/settings', authenticateAdmin, async (req, res) => {
    const { autoApprove } = req.body;
    if (autoApprove === undefined) {
        return res.status(400).json({ success: false, message: 'Settings parameter missing' });
    }
    try {
        const updated = await db.updateSettings({ autoApprove: !!autoApprove });
        return res.json({ success: true, message: 'Settings updated successfully', settings: updated });
    } catch(err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 14. Admin: Simulate Outdated Announcement (Admin only)
app.post('/api/admin/estimates/clear', authenticateAdmin, async (req, res) => {
    try {
        await db.clearEstimates();
        notifyEstimates();
        return res.json({ success: true, message: 'All estimates cleared.' });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

app.post('/api/admin/ffa/clear', authenticateAdmin, async (req, res) => {
    try {
        await db.clearFreeForAll();
        notifyFreeForAll();
        return res.json({ success: true, message: 'Free For All cleared.' });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});


app.post('/api/admin/edit-user', authenticateAdmin, async (req, res) => {
    const { userId, username, password, profilePic } = req.body;
    try {
        const user = await db.getUserById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        
        const updates = {};
        
        if (username && username.trim() !== user.username) {
            const existing = await db.getUserByUsername(username.trim());
            if (existing && existing.id !== userId) {
                return res.status(400).json({ success: false, message: 'Username already taken.' });
            }
            updates.username = username.trim();
            // Optional: Also update their existing estimates/announcements so they don't break.
            // For now just updating the user is enough.
        }
        
        if (password) {
            updates.passwordHash = await bcrypt.hash(password, 10);
        }
        
        if (profilePic !== undefined) {
            updates.profilePic = profilePic;
        }
        
        await db.adminUpdateUser(userId, updates);
        return res.json({ success: true, message: 'User updated successfully.' });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Failed to update user.' });
    }
});

// 15. User: Update Profile (User only)
app.post('/api/profile', authenticateUser, async (req, res) => {
    const { username, password, profilePic, enableBg, bgImage } = req.body;
    const userId = req.user.id;
    
    try {
        const user = await db.getUserById(userId);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }
        
        // Validate new username if provided and different
        if (username && username.trim() && username.trim() !== user.username) {
            const trimmedUser = username.trim();
            if (trimmedUser.length < 3) {
                return res.status(400).json({ success: false, message: 'Username must be at least 3 characters long' });
            }
            const existing = await db.getUserByUsername(trimmedUser);
            if (existing) {
                return res.status(400).json({ success: false, message: 'Username already taken' });
            }
            user.username = trimmedUser;
        }
        
        // Validate new PIN if provided
        if (password) {
            const pinRegex = /^\d{4,6}$/;
            if (!pinRegex.test(password)) {
                return res.status(400).json({ success: false, message: 'PIN must be between 4 and 6 numeric digits long' });
            }
            user.passwordHash = await bcrypt.hash(password, 10);
        }
        
        // Save profile picture base64 string if provided
        if (profilePic !== undefined) {
            if (profilePic && !profilePic.startsWith('data:image/')) {
                return res.status(400).json({ success: false, message: 'Invalid profile picture format' });
            }
            user.profilePic = profilePic;
        }

        // Save custom background toggle
        if (enableBg !== undefined) {
            user.enableBg = !!enableBg;
        }

        // Save custom background image
        if (bgImage !== undefined) {
            if (bgImage && !bgImage.startsWith('data:image/')) {
                return res.status(400).json({ success: false, message: 'Invalid background image format' });
            }
            user.bgImage = bgImage;
        }
        
        await db.save();

        // Refresh active announcement if this user is the author
        const activeAnn = await db.getAnnouncement();
        if (activeAnn.username === user.username || activeAnn.username === req.user.username) {
            if (activeAnn.username === req.user.username && user.username !== req.user.username) {
                activeAnn.username = user.username;
            }
            // Update active background configuration
            activeAnn.bgImage = user.enableBg ? (user.bgImage || null) : null;
            await db.save();
            notifyAnnouncement(activeAnn);
        }
        
        // Generate new JWT cookie since username/details could have changed
        const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '24h' });
        res.cookie('token', token, { httpOnly: true, secure: false, path: '/', maxAge: 24 * 60 * 60 * 1000 });
        
        return res.json({
            success: true,
            message: 'Profile updated successfully',
            user: {
                id: user.id,
                username: user.username,
                profilePic: user.profilePic,
                enableBg: !!user.enableBg,
                bgImage: user.bgImage || null
            }
        });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 16. Estimates: Add guessed location
app.post('/api/estimates', authenticateUser, async (req, res) => {
    const { text } = req.body;
    if (!text || !text.trim()) {
        return res.status(400).json({ success: false, message: 'Estimate content cannot be empty' });
    }
    if (text.length > 200) {
        return res.status(400).json({ success: false, message: 'Estimate must be under 200 characters' });
    }
    try {
        const user = await db.getUserById(req.user.id);
        const profilePic = user ? (user.profilePic || null) : null;
        const bgImage = (user && user.enableBg) ? (user.bgImage || null) : null;
        const item = await db.addEstimate(req.user.username, text.trim(), profilePic, bgImage);
        notifyEstimates();
        return res.json({ success: true, estimate: item });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 17. Estimates: Delete guessed location (author or admin)
app.delete('/api/estimates/:id', authenticateUserOrAdmin, async (req, res) => {
    const { id } = req.params;
    try {
        const estimates = await db.getEstimates();
        const target = estimates.find(e => e.id === id);
        if (!target) {
            return res.status(404).json({ success: false, message: 'Estimate not found' });
        }
        
        const isAdmin = !!req.admin;
        if (!isAdmin && (!req.user || target.username !== req.user.username)) {
            return res.status(403).json({ success: false, message: 'You are only allowed to delete your own estimates.' });
        }
        await db.deleteEstimate(id);
        notifyEstimates();
        return res.json({ success: true, message: 'Estimate deleted successfully' });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 18. Free For All: Add message
app.post('/api/free-for-all', authenticateUser, async (req, res) => {
    const { text } = req.body;
    if (!text || !text.trim()) {
        return res.status(400).json({ success: false, message: 'Message content cannot be empty' });
    }
    if (text.length > 300) {
        return res.status(400).json({ success: false, message: 'Message must be under 300 characters' });
    }
    try {
        const item = await db.addFreeForAll(req.user.username, text.trim());
        notifyFreeForAll();
        return res.json({ success: true, message: item });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// 19. Free For All: Delete message (author or admin)
app.delete('/api/free-for-all/:id', authenticateUserOrAdmin, async (req, res) => {
    const { id } = req.params;
    try {
        const messages = await db.getFreeForAll();
        const target = messages.find(m => m.id === id);
        if (!target) {
            return res.status(404).json({ success: false, message: 'Message not found' });
        }
        
        const isAdmin = !!req.admin;
        if (!isAdmin && (!req.user || target.username !== req.user.username)) {
            return res.status(403).json({ success: false, message: 'You are only allowed to delete your own messages.' });
        }
        await db.deleteFreeForAll(id);
        notifyFreeForAll();
        return res.json({ success: true, message: 'Message deleted successfully' });
    } catch (err) {
        console.error(err);
        return res.status(500).json({ success: false, message: 'Internal Server Error' });
    }
});

// Background loop for Estimates: auto-wipe after 10 minutes
setInterval(async () => {
    try {
        if (!db) return;
        const nextClearStr = await db.getEstimatesNextClear();
        const nextClearTime = new Date(nextClearStr).getTime();
        const timeLeft = nextClearTime - Date.now();
        
        if (timeLeft <= 0) {
            await db.clearEstimates();
            notifyEstimates();
        } else {
            // Also notify clients of the new countdown
            const secondsLeft = Math.max(0, Math.ceil(timeLeft / 1000));
            const estimates = await db.getEstimates();
            broadcast({ type: 'estimates', estimates, secondsLeft });
        }
    } catch (err) {
        console.error('Error in timer loop:', err);
    }
}, 1000);

// Background loop for Free For All: auto-wipe after 30 minutes
setInterval(async () => {
    try {
        if (!db) return;
        const nextClearStr = await db.getFreeForAllNextClear();
        const nextClearTime = new Date(nextClearStr).getTime();
        const timeLeft = nextClearTime - Date.now();
        
        if (timeLeft <= 0) {
            await db.clearFreeForAll();
            notifyFreeForAll();
        } else {
            const secondsLeft = Math.max(0, Math.ceil(timeLeft / 1000));
            const messages = await db.getFreeForAll();
            broadcast({ type: 'freeForAll', messages, secondsLeft });
        }
    } catch (err) {
        console.error('Error in FFA timer loop:', err);
    }
}, 1000);

db.init(DEFAULT_ADMIN_USER, DEFAULT_ADMIN_PASS).then(() => {
    console.log('Database initialized successfully.');
    app.listen(PORT, () => {
        console.log(`Server running at http://localhost:${PORT}`);
    });
}).catch(err => {
    console.error('Failed to start server:', err);
});
