const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*", methods: ["GET", "POST"] } });

// ==========================================
// ADVANCED STATE MANAGEMENT (Multiple Rooms)
// ==========================================
const activeAuctions = {
    'ROOM_ROLEX': {
        roomId: 'ROOM_ROLEX',
        itemId: 'ITM-001',
        itemName: 'Vintage Rolex Daytona',
        basePrice: 500,
        currentBid: 500,
        highestBidder: 'No Bids Yet',
        likes: 0,
        timeLeft: 60,
        status: 'active',
        chatHistory: [],
        topBidders: {}
    },
    'ROOM_IPHONE': {
        roomId: 'ROOM_IPHONE',
        itemId: 'ITM-002',
        itemName: 'iPhone 16 Pro Max - Sealed',
        basePrice: 1000,
        currentBid: 1000,
        highestBidder: 'No Bids Yet',
        likes: 0,
        timeLeft: 120,
        status: 'active',
        chatHistory: [],
        topBidders: {}
    },
'ROOM_LAPTOP': {
        roomId: 'ROOM_LAPTOP',
        itemId: 'ITM-003',
        itemName: 'Mac book pro',
        basePrice: 150000,
        currentBid: 100000,
        highestBidder: 'No Bids Yet',
        likes: 0,
        timeLeft: 120,
        status: 'active',
        chatHistory: [],
        topBidders: {}
    },
    'ROOM_BUDS': {
        roomId: 'ROOM_HOUSE',
        itemId: 'ITM-004',
        itemName: 'Buds pro',
        basePrice: 10000,
        currentBid: 5000,
        highestBidder: 'No Bids Yet',
        likes: 0,
        timeLeft: 120,
        status: 'active',
        chatHistory: [],
        topBidders: {}
    }
};

// ========================
// API For Rooms
// ========================

app.get('/api/rooms', (req, res) => {
    const roomList = Object.keys(activeAuctions).map(key => {
        return {
            roomId: activeAuctions[key].roomId,
            title: activeAuctions[key].itemName,
            currentBid: activeAuctions[key].currentBid,
            status: activeAuctions[key].status
        };
    });
    res.json(roomList);
});

let connectedUsers = 0;

// ==========================================
// GLOBAL TIMER FOR ALL ROOMS
// ==========================================

setInterval(() => {
    for (const roomId in activeAuctions) {
        let auction = activeAuctions[roomId];

        if (auction.status === 'active' && auction.timeLeft > 0) {
            auction.timeLeft--;

            io.to(roomId).emit('timerTick', auction.timeLeft);

            if (auction.timeLeft === 0) {
                auction.status = 'sold';
                io.to(roomId).emit('itemSold', {
                    winner: auction.highestBidder,
                    amount: auction.currentBid
                });
                console.log(`[${roomId}] Auction Finished. Sold to ${auction.highestBidder}`);
            }
        }
    }
}, 1000);


io.on('connection', (socket) => {
    connectedUsers++;
    console.log('User Connected:', socket.id);

    // 1. Join Specific Auction Room
    socket.on('joinAuctionRoom', ({ username, roomId }) => {
        socket.username = username || 'Anonymous';
        socket.currentRoom = roomId;

        if (activeAuctions[roomId]) {
            socket.join(roomId); // Socket.IO Room magic!

            // Send current state of THAT specific room
            socket.emit('auctionState', activeAuctions[roomId]);

            // Announce to others IN THAT ROOM only
            io.to(roomId).emit('userJoined', { user: socket.username });
            console.log(`${socket.username} joined ${roomId}`);
        } else {
            socket.emit('error', 'Auction room not found!');
        }
    });

    // 2. Place Bid in Specific Room
    socket.on('placeBid', (bidAmount) => {
        const roomId = socket.currentRoom;
        const auction = activeAuctions[roomId];

        if (!auction) return;
        if (auction.status !== 'active') {
            socket.emit('bidRejected', 'Auction is closed!');
            return;
        }
        if (bidAmount <= auction.currentBid) {
            socket.emit('bidRejected', `Bid must be higher than $${auction.currentBid}`);
            return;
        }

        auction.currentBid = bidAmount;
        auction.highestBidder = socket.username;
        auction.timeLeft += 10;
        auction.topBidders[socket.username] = bidAmount;

        socket.emit('bidAccepted', `You are the highest bidder at $${bidAmount}!`);

        io.to(roomId).emit('newBidUpdate', {
            amount: bidAmount,
            bidder: socket.username,
            timeLeft: auction.timeLeft
        });
    });

    // 3. Room-Specific Chat
    socket.on('sendChatMessage', (msg) => {
        const roomId = socket.currentRoom;
        if (activeAuctions[roomId]) {
            const chatObj = { user: socket.username, text: msg, time: new Date().toLocaleTimeString() };
            activeAuctions[roomId].chatHistory.push(chatObj);

            io.to(roomId).emit('receiveChatMessage', chatObj);
        }
    });

    // 4. Admin Event: Start Next Round for a Specific Room
    socket.on('startNextRound', (roomId) => {
        if (activeAuctions[roomId] && activeAuctions[roomId].status === 'sold') {
            activeAuctions[roomId] = {
                ...activeAuctions[roomId],
                itemId: `ITM-${Math.floor(Math.random() * 1000)}`,
                itemName: `Mystery Box for ${roomId}`,
                currentBid: activeAuctions[roomId].basePrice,
                highestBidder: 'No Bids Yet',
                timeLeft: 60,
                status: 'active',
                topBidders: {},
                chatHistory: []
            };

            console.log(`Admin restarted ${roomId}`);
            io.to(roomId).emit('newRoundStarted', activeAuctions[roomId]);
        }
    });

    socket.on('disconnect', () => {
        connectedUsers--;
        console.log('User Disconnected:', socket.id);
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 Multi-Room Auction Server running on http://localhost:${PORT}`);
});