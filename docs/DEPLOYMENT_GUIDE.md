# NewsWork Manager - Production VPS Deployment Guide

## Target Environment
- **OS**: Ubuntu 24.04 LTS / 22.04 LTS
- **Architecture**: Docker & Docker Compose with Nginx reverse proxy and HTTPS

## 1. Server Provisioning
```bash
# Update server packages
sudo apt update && sudo apt upgrade -y

# Install Docker & Docker Compose
sudo apt install -y docker.io docker-compose-v2 git curl ufw

# Configure Firewall
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

## 2. Deploy Repository
```bash
git clone https://github.com/your-org/newswork-manager.git /opt/newswork-manager
cd /opt/newswork-manager/docker

# Configure production environment
cp .env.example .env
nano .env
```

## 3. Run Docker Stack
```bash
docker compose up -d --build

# Verify container health
docker compose ps
docker compose logs -f api
```

## 4. Setup Automated Backup Cron Job
```bash
chmod +x /opt/newswork-manager/docker/backup.sh
crontab -e

# Run backup daily at 2:00 AM Dhaka time (UTC 20:00)
0 20 * * * /opt/newswork-manager/docker/backup.sh >> /var/log/newswork_backup.log 2>&1
```
