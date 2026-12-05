'use strict';

const express = require('express');
const morgan = require('morgan');
const path = require('node:path');
const { createProxyMiddleware } = require('http-proxy-middleware');

const app = express();
const build = path.resolve(__dirname, '..', 'dist');
const spaPaths = [
    '/', '/feed', '/feed/category', '/post/:id', '/profile', '/profile/:id',
    '/settings', '/settings/account', '/settings/notifications', '/settings/privacy',
    '/appeals/statistics', '/replies/:commentId', '/search'
];

app.use(morgan('dev'));
app.use('/api', createProxyMiddleware({
    target: process.env.MINDLEAK_API_URL || 'https://mindleak.ru/api',
    changeOrigin: true,
    proxyTimeout: 10000
}));
app.use(express.static(build, {
    index: false,
    setHeaders(response, file) {
        if (path.extname(file) === '.hbs') response.type('text/plain; charset=utf-8');
    }
}));
app.get(spaPaths, (request, response) => {
    response.sendFile('index.html', { root: build });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`http://localhost:${port}`));
