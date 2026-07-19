const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// --- Schemas ---

const userSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    username: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    status: { type: String, default: 'pending' },
    profilePic: { type: String, default: null },
    enableBg: { type: Boolean, default: false },
    bgImage: { type: String, default: null },
    createdAt: { type: Date, default: Date.now }
});

const adminSchema = new mongoose.Schema({
    username: { type: String, required: true },
    passwordHash: { type: String, required: true }
});

const settingsSchema = new mongoose.Schema({
    autoApprove: { type: Boolean, default: false }
});

const announcementSchema = new mongoose.Schema({
    username: { type: String, required: true },
    content: { type: String, required: true },
    bgImage: { type: String, default: null },
    createdAt: { type: Date, default: Date.now }
});

const estimateSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    username: { type: String, required: true },
    text: { type: String, required: true },
    profilePic: { type: String, default: null },
    bgImage: { type: String, default: null },
    createdAt: { type: Date, default: Date.now }
});

const freeForAllSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    username: { type: String, required: true },
    text: { type: String, required: true },
    createdAt: { type: Date, default: Date.now }
});

const timersSchema = new mongoose.Schema({
    type: { type: String, required: true, unique: true }, // 'estimates' or 'freeForAll'
    nextClear: { type: Date, required: true }
});

// --- Models ---
const User = mongoose.model('User', userSchema);
const Admin = mongoose.model('Admin', adminSchema);
const Settings = mongoose.model('Settings', settingsSchema);
const Announcement = mongoose.model('Announcement', announcementSchema);
const Estimate = mongoose.model('Estimate', estimateSchema);
const FreeForAll = mongoose.model('FreeForAll', freeForAllSchema);
const Timer = mongoose.model('Timer', timersSchema);

class MongoDatabase {
    constructor() {}

    async init(defaultAdminUsername, defaultAdminPassword) {
        try {
            const mongoUri = process.env.MONGO_URI;
            if (!mongoUri) {
                throw new Error("MONGO_URI environment variable is required.");
            }
            
            await mongoose.connect(mongoUri);
            console.log("Connected to MongoDB");

            // Ensure singletons exist
            let settings = await Settings.findOne();
            if (!settings) await Settings.create({ autoApprove: false });

            let announcement = await Announcement.findOne();
            if (!announcement) await Announcement.create({
                username: 'System',
                content: 'Welcome to the Secure Portal! No announcements posted yet.'
            });

            let admin = await Admin.findOne();
            if (!admin) {
                await this.seedAdmin(defaultAdminUsername, defaultAdminPassword);
            }

            let estTimer = await Timer.findOne({ type: 'estimates' });
            if (!estTimer) await Timer.create({ type: 'estimates', nextClear: new Date(Date.now() + 10 * 60 * 1000) });

            let ffaTimer = await Timer.findOne({ type: 'freeForAll' });
            if (!ffaTimer) await Timer.create({ type: 'freeForAll', nextClear: new Date(Date.now() + 30 * 60 * 1000) });

        } catch (error) {
            console.error('Failed to initialize database:', error);
            throw error;
        }
    }

    async seedAdmin(username, password) {
        const passwordHash = await bcrypt.hash(password, 10);
        await Admin.deleteMany({});
        await Admin.create({ username, passwordHash });
    }

    async getUsers() {
        return await User.find({}).lean();
    }

    async getUserById(id) {
        return await User.findOne({ id }).lean();
    }

    async getUserByUsername(username) {
        // Case insensitive search
        return await User.findOne({ username: new RegExp(`^${username}$`, 'i') }).lean();
    }

    async addUser(username, password, status = 'pending') {
        if (await this.getUserByUsername(username)) {
            throw new Error('Username already exists');
        }

        const passwordHash = await bcrypt.hash(password, 10);
        const newUser = new User({
            id: '_' + Math.random().toString(36).substr(2, 9),
            username: username,
            passwordHash: passwordHash,
            status: status
        });

        await newUser.save();
        return newUser.toObject();
    }

    async updateUserStatus(id, status) {
        if (!['approved', 'rejected', 'pending'].includes(status)) {
            throw new Error('Invalid status');
        }
        const user = await User.findOneAndUpdate({ id }, { status }, { new: true }).lean();
        if (!user) throw new Error('User not found');
        return user;
    }

    async deleteUser(id) {
        const user = await User.findOneAndDelete({ id }).lean();
        if (!user) throw new Error('User not found');
        
        // Remove their estimates as well
        await Estimate.deleteMany({ username: user.username });
        return user;
    }

    async adminUpdateUser(id, updates) {
        const user = await User.findOneAndUpdate({ id }, updates, { new: true }).lean();
        if (!user) throw new Error('User not found');
        return user;
    }
    
    // Alias for frontend
    async updateUser(user) {
        return await this.adminUpdateUser(user.id, user);
    }

    async getAnnouncement() {
        return await Announcement.findOne().lean();
    }

    async updateAnnouncement(username, content, bgImage = null) {
        const doc = await Announcement.findOne();
        if (doc) {
            doc.username = username;
            doc.content = content;
            doc.bgImage = bgImage;
            doc.createdAt = new Date();
            await doc.save();
            return doc.toObject();
        }
        return null;
    }

    async clearAnnouncement() {
        const doc = await Announcement.findOne();
        if (doc) {
            doc.username = 'System';
            doc.content = 'No active announcements at this time.';
            doc.createdAt = new Date();
            await doc.save();
            return doc.toObject();
        }
        return null;
    }

    async getAdmin() {
        return await Admin.findOne().lean();
    }

    async getSettings() {
        return await Settings.findOne().lean();
    }

    async updateSettings(newSettings) {
        const settings = await Settings.findOneAndUpdate({}, newSettings, { new: true }).lean();
        return settings;
    }

    async getEstimates() {
        return await Estimate.find({}).sort({ createdAt: 1 }).lean();
    }

    async getEstimatesNextClear() {
        const timer = await Timer.findOne({ type: 'estimates' }).lean();
        return timer ? timer.nextClear.toISOString() : new Date().toISOString();
    }

    async addEstimate(username, text, profilePic, bgImage) {
        const item = await Estimate.create({
            id: '_' + Math.random().toString(36).substring(2, 11),
            username,
            text,
            profilePic,
            bgImage
        });
        return item.toObject();
    }

    async deleteEstimate(id) {
        await Estimate.findOneAndDelete({ id });
    }

    async clearEstimates() {
        await Estimate.deleteMany({});
        const nextClear = new Date(Date.now() + 10 * 60 * 1000);
        await Timer.findOneAndUpdate({ type: 'estimates' }, { nextClear });
    }

    async getFreeForAll() {
        return await FreeForAll.find({}).sort({ createdAt: 1 }).lean();
    }

    async addFreeForAll(username, text) {
        const count = await FreeForAll.countDocuments();
        if (count >= 50) {
            // Remove oldest
            const oldest = await FreeForAll.findOne().sort({ createdAt: 1 });
            if (oldest) await FreeForAll.findByIdAndDelete(oldest._id);
        }

        const item = await FreeForAll.create({
            id: '_' + Math.random().toString(36).substring(2, 11),
            username,
            text
        });
        return item.toObject();
    }

    async getFreeForAllNextClear() {
        const timer = await Timer.findOne({ type: 'freeForAll' }).lean();
        return timer ? timer.nextClear.toISOString() : new Date().toISOString();
    }

    async clearFreeForAll() {
        await FreeForAll.deleteMany({});
        const nextClear = new Date(Date.now() + 30 * 60 * 1000);
        await Timer.findOneAndUpdate({ type: 'freeForAll' }, { nextClear });
    }

    async deleteFreeForAll(id) {
        await FreeForAll.findOneAndDelete({ id });
    }
}

module.exports = MongoDatabase;
