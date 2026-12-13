#!/bin/sh
# Keeps the phone-remote server running; it exits on purpose after an update and is restarted here.
cd "$(dirname "$0")"
sleep 8
while true; do
  node service.js >>/tmp/grin-home.log 2>&1
  sleep 2
done
