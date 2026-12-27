#!/bin/bash

# ============================================================
# Getway - Safe Auto Deployment
# Mac -> GitHub -> VPS
#
# IMPORTANT:
# - Server .env files are NEVER overwritten.
# - Server uploads are NEVER deleted.
# - Local uploads can ADD/UPDATE files on server.
# - Server-only upload files are NEVER deleted.
# ============================================================

set -e

# ============================================================
# 1. SERVER CONFIG
# ============================================================

SERVER_IP="217.216.79.58"
SERVER_USER="root"
SSH_SOCKET="/tmp/ssh-getway-master"

# VPS paths (Update these according to your VPS setup)
BACKEND_PATH="/www/wwwroot/api.zetto.in"
FRONTEND_PATH="/www/wwwroot/zetto.store"
APP_FRONTEND_PATH="/www/wwwroot/app.zetto.store"

# Ports
BACKEND_PORT="8459"

# Start Command
BACKEND_START_COMMAND="node index.mjs"

echo ""
echo "============================================================"
echo "🚀 Getway Safe Auto Deployment Started"
echo "============================================================"
echo ""


# ============================================================
# 2. GITHUB PUSH
# ============================================================

echo "🚀 STEP 1: Checking Git status..."
git status

echo ""
echo "📦 Adding files..."
git add .

echo ""
echo "📝 Creating deployment commit..."
git commit -m "Auto-deploy commit $(date '+%Y-%m-%d %H:%M:%S')" || {
    echo "ℹ️ No new changes to commit."
}

echo ""
echo "☁️ Pushing to GitHub..."
if ! git push; then
    echo ""
    echo "❌ GitHub push FAILED."
    echo "🛑 Deployment stopped."
    exit 1
fi
echo ""
echo "✅ GitHub push successful."


# ============================================================
# 3. LOCAL FRONTEND BUILD (Vite)
# ============================================================

echo ""
echo "============================================================"
echo "🚀 STEP 2: Building Frontend locally"
echo "============================================================"

cd ./client
echo "📦 Installing Frontend dependencies..."
npm install

echo ""
echo "🏗️ Building Frontend (Vite)..."
if ! npm run build; then
    echo ""
    echo "❌ Frontend build FAILED."
    echo "🛑 Deployment stopped."
    exit 1
fi
cd ..
echo ""
echo "✅ Frontend build successful."

echo ""
echo "📦 Installing Zetto App Frontend dependencies..."
cd ./app
npm install

echo ""
echo "🏗️ Building Zetto App Frontend (Vite)..."
if ! npm run build; then
    echo ""
    echo "❌ Zetto App Frontend build FAILED."
    echo "🛑 Deployment stopped."
    exit 1
fi
cd ..
echo ""
echo "✅ Zetto App Frontend build successful."


# ============================================================
# 4. CHECK LOCAL DIRECTORIES
# ============================================================

echo ""
echo "============================================================"
echo "🚀 STEP 3: Checking local project structure"
echo "============================================================"

if [ ! -d "./server" ]; then
    echo "❌ ./server folder not found."
    exit 1
fi

if [ ! -d "./client/dist" ]; then
    echo "❌ ./client/dist folder not found (Build failed?)."
    exit 1
fi

if [ ! -d "./app/dist" ]; then
    echo "❌ ./app/dist folder not found (Build failed?)."
    exit 1
fi
echo "✅ Local project structure OK."


# ============================================================
# 5. OPEN ONE SSH CONNECTION
# ============================================================

echo ""
echo "============================================================"
echo "🚀 STEP 4: Opening SSH connection to VPS"
echo "============================================================"

rm -f "$SSH_SOCKET"
ssh -M -S "$SSH_SOCKET" -f -N "$SERVER_USER@$SERVER_IP"
echo "✅ SSH master connection established."


# ============================================================
# 6. PRE-DEPLOYMENT SERVER SAFETY CHECK
# ============================================================

echo ""
echo "============================================================"
echo "🚀 STEP 5: VPS Safety Check"
echo "============================================================"

ssh -S "$SSH_SOCKET" "$SERVER_USER@$SERVER_IP" \
    "BACKEND_PATH='$BACKEND_PATH' FRONTEND_PATH='$FRONTEND_PATH' APP_FRONTEND_PATH='$APP_FRONTEND_PATH' bash -s" << 'EOF'
set -e

echo "🔍 Checking backend directory ($BACKEND_PATH)..."
if [ ! -d "$BACKEND_PATH" ]; then
    echo "⚠️ Backend directory does not exist. Creating it..."
    mkdir -p "$BACKEND_PATH"
fi

echo "🔍 Checking frontend directory ($FRONTEND_PATH)..."
if [ ! -d "$FRONTEND_PATH" ]; then
    echo "⚠️ Frontend directory does not exist. Creating it..."
    mkdir -p "$FRONTEND_PATH"
fi

echo "🔍 Checking Zetto App directory ($APP_FRONTEND_PATH)..."
if [ ! -d "$APP_FRONTEND_PATH" ]; then
    echo "⚠️ $APP_FRONTEND_PATH does not exist. Creating it..."
    mkdir -p "$APP_FRONTEND_PATH"
fi

echo "🔍 Checking backend uploads directory..."
if [ ! -d "$BACKEND_PATH/uploads" ]; then
    echo "⚠️ uploads folder does not exist. Creating it..."
    mkdir -p "$BACKEND_PATH/uploads"
fi
echo "✅ uploads folder exists ($BACKEND_PATH/uploads)."

echo "🔍 Checking environment files..."
if [ -f "$BACKEND_PATH/.env" ]; then
    echo "✅ Backend .env exists."
else
    echo "⚠️ Backend .env not found."
fi

echo ""
echo "🧹 Cleaning up old Frontend files ($FRONTEND_PATH)..."
find "$FRONTEND_PATH" -mindepth 1 -maxdepth 1 ! -name '.well-known' ! -name '.htaccess' -exec rm -rf {} +
echo "✅ Frontend old files cleaned."

echo "🧹 Cleaning up old Zetto App files ($APP_FRONTEND_PATH)..."
find "$APP_FRONTEND_PATH" -mindepth 1 -maxdepth 1 ! -name '.well-known' ! -name '.htaccess' -exec rm -rf {} +
echo "✅ Zetto App old files cleaned."

echo "ℹ️ Keeping Backend .env, uploads/, node_modules/, .well-known/, and backups untouched during Step 6 rsync."
EOF
echo "✅ VPS safety check and cleanup complete."


# ============================================================
# 7. BACKEND CODE SYNC
# ============================================================

echo ""
echo "============================================================"
echo "🚀 STEP 6: Syncing Backend Code"
echo "============================================================"
echo "⚠️ IMPORTANT:"
echo "   Backend .env will NOT be touched."
echo "   Backend uploads/ will NOT be deleted or synced here."

rsync -avz \
    --delete \
    --exclude='node_modules/' \
    --exclude='.git/' \
    --exclude='.env' \
    --exclude='.env.*' \
    --exclude='uploads/' \
    --exclude='.well-known/' \
    --exclude='.htaccess' \
    --exclude='*.zip' \
    --exclude='backend.log' \
    --exclude='backend.pid' \
    -e "ssh -S $SSH_SOCKET" \
    ./server/ \
    "$SERVER_USER@$SERVER_IP:$BACKEND_PATH/"

echo ""
echo "✅ Backend code sync complete."


# ============================================================
# 8. UPLOADS SYNC
# ============================================================

echo ""
echo "============================================================"
echo "🚀 STEP 7: Syncing Uploads Safely"
echo "============================================================"
if [ -d "./server/uploads" ]; then
    rsync -avz \
        --ignore-existing \
        -e "ssh -S $SSH_SOCKET" \
        ./server/uploads/ \
        "$SERVER_USER@$SERVER_IP:$BACKEND_PATH/uploads/"
    echo "✅ New upload files synced."
else
    echo "ℹ️ Local uploads folder does not exist. Skipping."
fi


# ============================================================
# 9. FRONTEND SYNC (Static Vite files)
# ============================================================

echo ""
echo "============================================================"
echo "🚀 STEP 8: Syncing Frontend (Vite Dist)"
echo "============================================================"

rsync -avz \
    --exclude='.well-known/' \
    --exclude='.htaccess' \
    -e "ssh -S $SSH_SOCKET" \
    ./client/dist/ \
    "$SERVER_USER@$SERVER_IP:$FRONTEND_PATH/"

echo ""
echo "✅ Frontend sync complete."

echo ""
echo "============================================================"
echo "🚀 STEP 8B: Syncing Zetto App Frontend ($APP_FRONTEND_PATH)"
echo "============================================================"

rsync -avz \
    --delete \
    --exclude='.well-known/' \
    --exclude='.htaccess' \
    -e "ssh -S $SSH_SOCKET" \
    ./app/dist/ \
    "$SERVER_USER@$SERVER_IP:$APP_FRONTEND_PATH/"

echo ""
echo "✅ Zetto App Frontend sync complete."


# ============================================================
# 10. SERVER DEPLOYMENT
# ============================================================

echo ""
echo "============================================================"
echo "🚀 STEP 9: Server Setup"
echo "============================================================"

ssh -S "$SSH_SOCKET" "$SERVER_USER@$SERVER_IP" \
    "BACKEND_PATH='$BACKEND_PATH' FRONTEND_PATH='$FRONTEND_PATH' APP_FRONTEND_PATH='$APP_FRONTEND_PATH' BACKEND_PORT='$BACKEND_PORT' BACKEND_START_COMMAND='$BACKEND_START_COMMAND' bash -s" << 'EOF'
set -e

if [ -d "/www/server/nodejs/v24.14.0/bin" ]; then
    export PATH="/www/server/nodejs/v24.14.0/bin:$PATH"
fi

echo "📦 Installing Backend production dependencies..."
cd "$BACKEND_PATH"
npm install --production
echo "✅ Backend dependencies installed."

echo ""
echo "🛑 Gracefully stopping old Backend process on port $BACKEND_PORT..."
if [ -f "/www/server/nodejs/vhost/pids/zetto.pid" ]; then
    kill -15 "$(cat /www/server/nodejs/vhost/pids/zetto.pid)" 2>/dev/null || true
fi
pkill -15 -f "$BACKEND_PATH/index.mjs" 2>/dev/null || true
fuser -k -15 "$BACKEND_PORT/tcp" 2>/dev/null || true

# Wait up to 8 seconds for graceful shutdown
for i in {1..8}; do
    if ! fuser "$BACKEND_PORT/tcp" >/dev/null 2>&1; then
        echo "✅ Backend stopped gracefully."
        break
    fi
    sleep 1
done

# If still bound to port after timeout, force terminate
if fuser "$BACKEND_PORT/tcp" >/dev/null 2>&1 || pgrep -f "$BACKEND_PATH/index.mjs" >/dev/null 2>&1; then
    echo "⚠️ Backend still active after 8s. Sending force kill..."
    pkill -9 -f "$BACKEND_PATH/index.mjs" 2>/dev/null || true
    fuser -k -9 "$BACKEND_PORT/tcp" 2>/dev/null || true
    sleep 1
fi
echo "✅ Backend port $BACKEND_PORT is ready."

echo ""
echo "🔐 Fixing permissions..."
chown -R www:www "$BACKEND_PATH" || true
chown -R www:www "$FRONTEND_PATH" || true
chown -R www:www "$APP_FRONTEND_PATH" || true
echo "✅ Permissions fixed."

echo ""
echo "🚀 Starting Backend..."
if [ -x "/www/server/nodejs/vhost/scripts/zetto.sh" ]; then
    su -s /bin/bash www /www/server/nodejs/vhost/scripts/zetto.sh
else
    cd "$BACKEND_PATH"
    nohup bash -c "$BACKEND_START_COMMAND" > "$BACKEND_PATH/backend.log" 2>&1 &
    echo $! > "$BACKEND_PATH/backend.pid"
fi
echo "✅ Backend started."

echo ""
echo "🔍 Checking Backend port..."
PORT_READY=0
for i in {1..15}; do
    if fuser "$BACKEND_PORT/tcp" >/dev/null 2>&1; then
        PORT_READY=1
        break
    fi
    sleep 1
done

if [ "$PORT_READY" -ne 1 ]; then
    echo "❌ Backend is NOT running on port $BACKEND_PORT"
    echo "📜 --- BACKEND CRASH LOGS ---"
    if [ -f "/www/wwwlogs/nodejs/zetto.log" ]; then
        tail -n 60 "/www/wwwlogs/nodejs/zetto.log" || true
    elif [ -f "$BACKEND_PATH/backend.log" ]; then
        tail -n 60 "$BACKEND_PATH/backend.log" || true
    fi
    echo "-----------------------------"
    exit 1
fi
echo "✅ Backend is running on port $BACKEND_PORT."

echo ""
echo "============================================================"
echo "✅ SERVER DEPLOYMENT SUCCESSFUL"
echo "============================================================"
EOF


# ============================================================
# 11. CLOSE SSH CONNECTION & CLEANUP
# ============================================================

echo ""
echo "============================================================"
echo "🔒 Closing SSH connection"
echo "============================================================"
ssh -S "$SSH_SOCKET" -O exit "$SERVER_USER@$SERVER_IP" || true
rm -f "$SSH_SOCKET"

echo ""
echo "============================================================"
echo "🧹 Cleaning up local dist folders..."
echo "============================================================"
if [ -d "./client/dist" ]; then
    rm -rf "./client/dist"
    echo "✅ Local client/dist folder deleted."
fi
if [ -d "./app/dist" ]; then
    rm -rf "./app/dist"
    echo "✅ Local app/dist folder deleted."
fi

echo ""
echo "============================================================"
echo "🎉 Getway Deployment Completed Successfully!"
echo "============================================================"
echo ""
