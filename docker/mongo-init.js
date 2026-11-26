db = db.getSiblingDB('newswork');

db.createUser({
  user: 'newswork_user',
  pwd: 'newswork_password_2026',
  roles: [
    {
      role: 'readWrite',
      db: 'newswork',
    },
  ],
});

print('Initialized NewsWork Manager database and application user.');
