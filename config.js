// Client ID för Spotify-appen i developer.spotify.com/dashboard.
// Ett Client ID är inte hemligt (det syns i inloggningslänken). Klienthemligheten behövs inte
// och ska aldrig in här: inloggningen använder PKCE direkt i webbläsaren.
// Lämnas det tomt frågar appen efter det och sparar det på enheten.
window.CM_CONFIG = {
  spotifyClientId: '9e0e901efff84bb79dbf6286addfbe86'
};
