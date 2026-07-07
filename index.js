const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*", methods: ["GET", "POST"] } });

let auctionHistory = [];
let roundCounter = 1;

let auctionState = {
    roundId: `RND-${roundCounter}`,
    itemId: 'ITM-001',
    itemName: 'Vintage Rolex Daytona',
    basePrice: 500,
    currentBid: 500,
    highestBidder: 'No Bids Yet',
    likes: 0,
    timeLeft: 60,
    status: 'active'
};

let chatHistory = [];
let topBidders = {};
let connectedUsers = 0;

// Timer Logic (Runs every second)
setInterval(() => {
    if (auctionState.status === 'active' && auctionState.timeLeft > 0) {
        auctionState.timeLeft--;
        io.emit('timerTick', auctionState.timeLeft);

        if (auctionState.timeLeft === 0) {
            auctionState.status = 'sold';
            io.emit('itemSold', { winner: auctionState.highestBidder, amount: auctionState.currentBid });

            // Save the old round data to History
            auctionHistory.push({
                roundId: auctionState.roundId,
                itemId: auctionState.itemId,
                winner: auctionState.highestBidder,
                winningBid: auctionState.currentBid,
                allBidders: { ...topBidders }
            });
            console.log(`Round ${auctionState.roundId} Finished. Waiting for Admin to start next.`);

        }
    }
}, 1000);

io.on('connection', (socket) => {
    connectedUsers++;
    console.log('User Connected:', socket.id);

    socket.on('joinAuction', (username) => {
        socket.username = username || 'Anonymous';
        socket.emit('auctionState', auctionState);
        io.emit('userJoined', { user: socket.username, totalUsers: connectedUsers });
    });

    socket.on('placeBid', (bidAmount) => {
        if (auctionState.status !== 'active') {
            socket.emit('bidRejected', 'Auction is closed!');
            return;
        }
        if (bidAmount <= auctionState.currentBid) {
            socket.emit('bidRejected', `Bid must be higher than $${auctionState.currentBid}`);
            return;
        }

        auctionState.currentBid = bidAmount;
        auctionState.highestBidder = socket.username;
        auctionState.timeLeft += 10;
        topBidders[socket.username] = bidAmount;

        socket.emit('bidAccepted', `You are the highest bidder at $${bidAmount}!`);
        io.emit('newBidUpdate', {
            amount: bidAmount,
            bidder: socket.username,
            timeLeft: auctionState.timeLeft
        });
    });

    socket.on('sendChatMessage', (msg) => {
        const chatObj = { user: socket.username, text: msg, time: new Date().toLocaleTimeString() };
        chatHistory.push(chatObj);
        if(chatHistory.length > 50) chatHistory.shift();
        io.emit('receiveChatMessage', chatObj);
    });

    socket.on('userTyping', () => {
        socket.broadcast.emit('showTyping', socket.username);
    });

    socket.on('likeItem', () => {
        auctionState.likes++;
        io.emit('likesUpdated', auctionState.likes);
    });

    socket.on('requestLeaderboard', () => {
        const sortedBidders = Object.entries(topBidders).sort((a, b) => b[1] - a[1]);
        socket.emit('leaderboardData', sortedBidders);
    });

    socket.on('triggerAnnouncement', (msg) => {
        io.emit('adminAnnouncement', msg);
    });

    socket.on('startNextRound', () => {
        if (auctionState.status === 'sold') {
            roundCounter++;
            auctionState = {
                roundId: `RND-${roundCounter}`,
                itemId: `ITM-00${roundCounter}`,
                itemName: `Mystery Item ${roundCounter}`,
                basePrice: 500,
                currentBid: 500,
                highestBidder: 'No Bids Yet',
                likes: 0,
                timeLeft: 60,
                status: 'active'
            };
            topBidders = {}; // Clear previous bidders

            console.log(`Admin started round ${auctionState.roundId}`);
            // Broadcast new round details to all Flutter clients
            io.emit('newRoundStarted', auctionState);
        }
    });

    socket.on('disconnect', () => {
        connectedUsers--;
        io.emit('userLeft', { user: socket.username, totalUsers: connectedUsers });
        console.log('User Disconnected:', socket.id);
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 Live Auction Server running on http://localhost:${PORT}`);
});