module.exports = new Proxy({}, {
  get(_, url) {
    const family = String(url).includes('Fraunces') ? 'Fraunces' : 'Montserrat';
    return "@font-face { font-family: '" + family + "'; src: local('Arial'); }";
  },
});
