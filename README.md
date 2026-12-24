# DisDump

DisDump is a client-side web application that downloads and organizes the attachments linked in your Discord data export (`package.zip`). It automatically sorts downloaded media into structured subfolders by file extension and provides a built-in media viewer.

Live Web App: https://dump.vincentchan.uk

DisDump is not affiliated with or endorsed by Discord.

## How It Works

When you request your data from Discord under **User Settings > Data & Privacy**, the delivered `package.zip` does not contain the actual media files. Instead, it contains raw text logs (JSON or CSV files) of the messages you sent, with links to their attachments.

DisDump downloads those attachments directly through the browser:

1. **In-Memory Stream Parsing:** Using `fflate`, DisDump reads your message logs in memory, without uploading them to any server.
2. **Attachment URL Extraction:** It scans message content and attachment properties for Discord CDN URLs (`cdn.discordapp.com` and `media.discordapp.net`).
3. **Timestamp Normalization:** DisDump prefixes each filename with the message timestamp in UTC, falling back to the attachment ID's creation time when unavailable, and the attachment ID (e.g., `YYYY-MM-DD_HH-MM-SS_<attachment-id>_filename.png`), so files in each folder sort chronologically.
4. **Direct Disk Writes:** Using the browser's native **File System Access API** (`showDirectoryPicker`), DisDump downloads up to 16 files at a time and writes them to extension-based folders on your drive (`/png/`, `/jpg/`, `/mp4/`, `/pdf/`). Running an export again with the same folder downloads only the files that are missing. This requires a Chromium-based browser such as Chrome or Edge.

![Organized Folder Structure](assets/5.png)

Your browser fetches the files directly from Discord's content delivery network, so the total download can be far larger than `package.zip` itself.

**Important Note:** Run your export through DisDump soon after you receive it. Attachment links in an export can be signed and expire, and Discord can remove files when the message, channel, or server they were posted in is deleted. DisDump cannot recover files Discord no longer serves.

---

## Local & Offline Label Indexing

DisDump supports visual categorization and OCR search across your saved images using a local vision-language model.

![DisDump Label Search Interface](assets/4.png)

To index and search your downloaded images with visual tags and OCR using your own NVIDIA GPU:

- Setup instructions & documentation: [`label-script/README.md`](label-script/README.md)
- Python indexing script: [`label-script/qwen-rtx.py`](label-script/qwen-rtx.py)

## Self-Hosting

DisDump runs client-side with no build step. You can host it locally using Python:

```bash
# Clone the repository
git clone https://github.com/vincentchanuk/DisDump.git
cd DisDump

# Start a local web server on port 8000
python -m http.server 8000
```

Then open http://localhost:8000.
