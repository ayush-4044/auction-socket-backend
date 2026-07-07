const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*", methods: ["GET", "POST"] } });

// --- APPLICATION STATE (In-Memory Database) ---
let auctionState = {
    itemId: 'ITM-001',
    itemName: 'Vintage Rolex Daytona',
    basePrice: 500,
    currentBid: 500,
    highestBidder: 'No Bids Yet',
    likes: 0,
    timeLeft: 60, // seconds
    status: 'active' // active, sold, waiting
};

let chatHistory = [];
let topBidders = {};
let connectedUsers = 0;

// Timer Logic (Runs every second)
setInterval(() => {
    if (auctionState.status === 'active' && auctionState.timeLeft > 0) {
        auctionState.timeLeft--;
        // EVENT 1: timerTick (Broadcast time every second)
        io.emit('timerTick', auctionState.timeLeft);

        if (auctionState.timeLeft === 0) {
            auctionState.status = 'sold';
            // EVENT 2: itemSold
            io.emit('itemSold', { winner: auctionState.highestBidder, amount: auctionState.currentBid });

            setTimeout(() => {
                // EVENT 3: nextItemPreview
                io.emit('nextItemPreview', 'Next item: Rare Pokemon Card starting in 10s!');
            }, 5000);
        }
    }
}, 1000);


io.on('connection', (socket) => {
    connectedUsers++;
    console.log('User Connected:', socket.id);

    // EVENT 4: joinAuction (Client -> Server)
    socket.on('joinAuction', (username) => {
        socket.username = username || 'Anonymous';

        // EVENT 5: auctionState (Server -> Client: Send initial data)
        socket.emit('auctionState', auctionState);

        // EVENT 6: userJoined (Server -> All Clients)
        io.emit('userJoined', { user: socket.username, totalUsers: connectedUsers });
    });

    // EVENT 7: placeBid (Client -> Server)
    socket.on('placeBid', (bidAmount) => {
        if (auctionState.status !== 'active') {
            // EVENT 8: bidRejected
            socket.emit('bidRejected', 'Auction is closed!');
            return;
        }
        if (bidAmount <= auctionState.currentBid) {
            socket.emit('bidRejected', `Bid must be higher than $${auctionState.currentBid}`);
            return;
        }

        // Update State
        auctionState.currentBid = bidAmount;
        auctionState.highestBidder = socket.username;
        auctionState.timeLeft += 10; // Add 10 seconds on new bid

        topBidders[socket.username] = bidAmount; // Update leaderboard

        // EVENT 9: bidAccepted (To the bidder only)
        socket.emit('bidAccepted', `You are the highest bidder at $${bidAmount}!`);

        // EVENT 10: newBidUpdate (To everyone)
        io.emit('newBidUpdate', {
            amount: bidAmount,
            bidder: socket.username,
            timeLeft: auctionState.timeLeft
        });
    });

    // EVENT 11: sendChatMessage (Client -> Server)
    socket.on('sendChatMessage', (msg) => {
        const chatObj = { user: socket.username, text: msg, time: new Date().toLocaleTimeString() };
        chatHistory.push(chatObj);
        if(chatHistory.length > 50) chatHistory.shift(); // Keep last 50

        // EVENT 12: receiveChatMessage (Server -> All)
        io.emit('receiveChatMessage', chatObj);
    });

    // EVENT 13: userTyping (Client -> Server)
    socket.on('userTyping', () => {
        // EVENT 14: showTyping (Broadcast to others)
        socket.broadcast.emit('showTyping', socket.username);
    });

    // EVENT 15: likeItem (Client -> Server)
    socket.on('likeItem', () => {
        auctionState.likes++;
        // EVENT 16: likesUpdated (Server -> All)
        io.emit('likesUpdated', auctionState.likes);
    });

    // EVENT 17: requestLeaderboard (Client -> Server)
    socket.on('requestLeaderboard', () => {
        const sortedBidders = Object.entries(topBidders).sort((a, b) => b[1] - a[1]);
        // EVENT 18: leaderboardData (Server -> Client)
        socket.emit('leaderboardData', sortedBidders);
    });

    // EVENT 19: adminAnnouncement (Admin to All - Simulated)
    socket.on('triggerAnnouncement', (msg) => {
        io.emit('adminAnnouncement', msg);
    });

    // EVENT 20: disconnect
    socket.on('disconnect', () => {
        connectedUsers--;
        io.emit('userLeft', { user: socket.username, totalUsers: connectedUsers }); // Bonus event internally handled
        console.log('User Disconnected:', socket.id);
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 Live Auction Server running on http://localhost:${PORT}`);
});