'use strict';

const express = require('express');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const path = require('path');
const { createProxyMiddleware } = require('http-proxy-middleware');

const app = express();

app.use(morgan('dev'));
app.use('/api', createProxyMiddleware({
    target: process.env.MINDLEAK_API_URL || 'https://mindleak.ru/api',
    changeOrigin: true,
    proxyTimeout: 10000
}));
app.use(express.static(path.resolve(__dirname, '..', 'public')));
app.use(express.static(path.resolve(__dirname, '..', 'node_modules')));
app.use(express.static(path.resolve(__dirname, '..', 'dist'), { index: false }));
app.use('/dist', express.static(path.resolve(__dirname, '..', 'dist')));


app.use(bodyParser.json());
app.use(cookieParser());

app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
    res.header('Access-Control-Allow-Credentials', 'true');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    
    next();
});

//обработчик SPA
app.get(/\/(?!api|dist|node_modules).*/, (req, res) => {
    // Для всех маршрутов, которые не начинаются с /api, /dist, /node_modules
    res.sendFile(path.resolve(__dirname, '..', 'public', 'index.html'));
});

const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => {
    console.log(`http://localhost:${port}`);
});
