<p align="center">
  <img src=".github/readme-banner.jpg" alt="">
</p>

<h1 align="center">Files</h1>


Files is a self-hosted web app for managing a folder on your Docker host. You can browse, upload, download, preview, edit, move, copy, star, and permanently delete files.

[Quick start](#quick-start-with-docker) · [Use an existing folder](#use-an-existing-folder) · [Network access](#connect-from-another-device) · [Pocket ID](#sign-in-with-pocket-id) · [SMB drives](#connect-smb-drives) · [Updates and backups](#update-stop-or-back-up) · [Troubleshooting](#troubleshooting)

<a id="install-with-docker"></a>

## Quick start with Docker

Install and start Docker Engine with the Compose plugin on Linux, or Docker Desktop on macOS or Windows. You also need `curl`. The image supports Linux `amd64` and `arm64` containers. Run the commands as the regular user who owns the data folder. On Windows, use a WSL2 shell with Docker integration enabled. [Docker Compose installation guide](https://docs.docker.com/compose/install/)

### 1. Start Files

```sh
mkdir -p file-browser/files-data
cd file-browser
if [ ! -f compose.yaml ]; then
  curl -fsSL https://raw.githubusercontent.com/jtenniswood/files/main/compose.yaml -o compose.yaml
fi
if [ ! -f .env ]; then
  (umask 077 && printf 'FILES_UID=%s\nFILES_GID=%s\n' "$(id -u)" "$(id -g)" > .env)
fi
docker compose up -d --wait
```

### 2. Set your password

1. Open [http://127.0.0.1:8080](http://127.0.0.1:8080) on the Docker host.
2. Run `docker compose logs files` in the same terminal and copy the latest **Files setup code**.
3. Enter the setup code and a password of at least 12 characters, then choose **Set password**. If Files restarts during setup, use the new code from the logs.

### 3. Open your files

Select **DATA** in the sidebar. It shows the contents of `files-data` beside `compose.yaml`. Copy a file into that folder on the host and reload the view, or upload a file in the browser and look for it on the host.

Use your browser’s Back and Forward buttons to revisit folders. Reloading the page keeps the current folder open.

The Compose file pulls `ghcr.io/jtenniswood/files:latest` from GitHub Container Registry. [View available image tags](https://github.com/jtenniswood/files/pkgs/container/files).

<a id="set-the-files-root-in-compose"></a>

## Use an existing folder

1. Choose an existing folder or mounted drive on the Docker host. Give the user identified by `FILES_UID` and `FILES_GID` read, write, and directory traversal permissions.
2. Edit `.env` beside `compose.yaml`. Set `FILES_DIRECTORY` to the host path. To change the name users see, set `FILES_ROOT` to a single top-level path such as `/Storage`. The default is `/DATA`. Files reserves `/mnt` and `/smb` for drives.

   ```dotenv
   FILES_DIRECTORY=/srv/files
   FILES_ROOT=/Storage
   ```

3. Apply the settings and reload Files. With the example above, `/srv/files/Documents` appears as `/Storage/Documents`.

   ```sh
   docker compose config --quiet
   docker compose up -d --wait
   ```

If you manage the bind mount directly in Compose, set its `source` to the host folder and keep its `target` at `/data`. Include the same `-f` arguments whenever you run Compose commands with an overlay.

The host folder also contains `.files-state`, which holds the account and starred items. Changing `FILES_DIRECTORY` switches which files and state Files uses. If you change `FILES_ROOT`, update any bookmarks that use the old path.

## Other Docker settings

Set these options in `.env` beside `compose.yaml`, then run `docker compose up -d --wait` again.

| Variable | What it controls | Default |
| --- | --- | --- |
| `FILES_DIRECTORY` | Host folder to manage. Use an existing absolute path to select a different folder. | `./files-data` |
| `FILES_ROOT` | Top-level path shown in Files, such as `/Storage`. Paths `/mnt` and `/smb` are reserved for drives. | `/DATA` |
| `FILES_MOUNT_POINTS` | JSON array of additional Docker mount destinations to show in the sidebar. | `[]` |
| `FILES_PUBLISH_PORT` | Port on the Docker host. | `8080` |
| `FILES_BIND_ADDRESS` | IP address on the Docker host where Files is available. | `127.0.0.1` |
| `FILES_PUBLIC_ORIGIN` | Optional HTTPS address for a reverse proxy, such as `https://files.example.com`. | Unset |
| `FILES_AUTH_MODE` | Select `password` for local sign-in or `oidc` for an OpenID Connect provider. | Uses OIDC when provider settings are supplied, otherwise uses password sign-in |
| `FILES_UID`, `FILES_GID` | Numeric user and group the container runs as. The install commands set them to your user and group. | `1000` |
| `FILES_MAX_UPLOAD_BYTES` | Maximum upload size per file. | `10737418240` (10 GiB) |
| `FILES_IMAGE` | Image tag to run. Set it to a `sha-…` tag to pin a specific build. | `ghcr.io/jtenniswood/files:latest` |

The sidebar shows **DATA** by default. To add a separate sidebar entry for another Docker bind mount, add the mount under `/data` in Compose and list its container path in `FILES_MOUNT_POINTS`. For example, for a mount at `/data/Archive`, set `FILES_MOUNT_POINTS='["/data/Archive"]'` in `.env`. You can browse ordinary folders and mounts inherited from the host inside the Files root.

## Show host folders as drives

Uncomment the optional `/mnt` bind mount under `volumes` in `compose.yaml`, then run `docker compose up -d --wait`. If you manage your own Docker configuration, add `-v /mnt:/mnt`. Keep the Files root directory separate from the folders you expose here.

Each readable folder directly inside `/mnt` appears as a drive. For example, `/mnt/Photos` appears as **Photos**, and `/mnt/Photos/2026` stays inside it. Files skips loose files and symbolic links. You don't need to list these drives in `FILES_MOUNT_POINTS`. Reload Files after adding or removing folders. The container user can edit drive contents wherever host permissions allow.

Right-click **DATA** or another local drive and choose **Rename mount** to change its name in the sidebar and folder breadcrumb in this browser. The drive's path stays the same. Clear the name and choose **Rename** to restore the default.

For a pinned folder, right-click its sidebar entry and choose **Rename in sidebar**. Files saves the label in this browser and still opens the original folder. Clear the label and choose **Rename** to restore the folder name.

Right-click a drive and choose **Hide from sidebar**. To restore a drive, open **Settings → Preferences → Hidden drives** and choose **Show in sidebar** beside its path. Hiding a drive only changes this browser's sidebar. The drive stays connected and accessible by path.

## Connect from another device

### HTTPS through a reverse proxy

1. Configure the proxy to serve Files at an HTTPS address such as `https://files.example.com`. If the proxy runs directly on the Docker host, use `http://127.0.0.1:8080` as the upstream. Give a proxy running elsewhere an upstream address it can reach.
2. Preserve the original `Host` header and set the proxy’s upload size limit and timeouts for the files you expect to transfer.
3. Set `FILES_PUBLIC_ORIGIN=https://files.example.com` in `.env`, using your actual HTTPS origin without a path. Run `docker compose up -d --wait` and open that address.

### Direct HTTP on a trusted local network

Set `FILES_BIND_ADDRESS` in `.env` to the Docker host’s specific LAN IP address, such as `192.168.1.50`. Run `docker compose up -d --wait`, then open `http://192.168.1.50:8080` from a device on the same network. Use your host’s IP address and the port configured in `FILES_PUBLISH_PORT`. HTTP sends passwords and files without encryption.

## Secure access to Files

Sign in with the account password. Open **Settings → Security** to change it or enable two-factor sign-in with a compatible authenticator app. Save the recovery codes so you can sign in if you lose access to your authenticator. Each code works once.

If you’re upgrading from a version with multiple accounts, Files keeps the first administrator’s password and two-factor settings. Access through additional accounts ends on upgrade. Files and starred items remain in place.

### Sign in with Pocket ID

Files can delegate sign-in to an OpenID Connect provider such as Pocket ID. Put Files behind an HTTPS reverse proxy that preserves the original `Host` header. The Files server must be able to reach the HTTPS endpoints in Pocket ID’s discovery document.

1. In Pocket ID, open **Administration → Clients** and create a **Confidential** client. Register `https://files.example.com/v1/auth/oidc/callback` as its callback URL using your Files domain.
2. In the client’s **Access** tab, choose **Selected groups**, select the groups that should manage this instance, and save. Everyone allowed to sign in has full access to the same Files workspace, including its connected drives.
3. Add these values to the `.env` beside `compose.yaml`. Copy the **Issuer** and **Client ID** from **Connection details** and use the client secret shown at creation.

   ```dotenv
   FILES_AUTH_MODE=oidc
   FILES_PUBLIC_ORIGIN=https://files.example.com
   FILES_OIDC_ISSUER=https://id.example.com
   FILES_OIDC_CLIENT_ID=your-client-id
   FILES_OIDC_CLIENT_SECRET=your-client-secret
   ```

4. Run `docker compose up -d --wait`, open the HTTPS Files address, and choose **Sign in**.

To return to local sign-in, set `FILES_AUTH_MODE=password` and run `docker compose up -d --wait`. Files uses the existing password and two-factor settings, or prompts for first-time setup. You can leave the Pocket ID settings in `.env` for the next time you switch. Signing out of Files ends the Files session. Your Pocket ID session stays active.

[Pocket ID client setup guide](https://pocket-id.org/docs/setup/connect-an-app)

## Update, stop, or back up

Before updating, back up the host data folder, including its hidden `.files-state` directory, and save a private copy of your Compose files and `.env`. Check the current [compose.yaml](compose.yaml) for changes and carry over any local bind mounts or overrides. Run these commands from the directory containing `compose.yaml` and `.env`.

```sh
docker compose pull
docker compose up -d --wait
```

If your deployment uses overlays, include them in both commands. Run `docker compose down` to stop and remove the container. Your files stay in the host folder. To restore an instance, restore the data folder with its `.files-state`, point `FILES_DIRECTORY` at it, and start Files with your saved Compose configuration. Run one container per data folder.

After an upgrade, any files still in the former Trash remain in the hidden `.files-state` directory on the host. In each entry folder, `entry.json` records the original path and `data` holds the file or folder. You can copy the contents back from the host.

## Connect SMB drives

Enable SMB drives on a Linux Docker Engine host with kernel 5.10 or newer, systemd, Node.js 24, and the `cifs-utils` package. Use a checkout of the Files repository for this guide. If you started with the quick start, keep your existing `compose.yaml` and `.env` and copy [deploy/compose.smb.yaml](deploy/compose.smb.yaml) from the checkout into the same directory. The host mounts shares and passes them into Files over a bind mount. [Docker mount propagation](https://docs.docker.com/engine/storage/bind-mounts/#configure-bind-propagation)

1. From the Files checkout, install the host service and socket. These files should remain writable only by root.

   ```sh
   sudo install -d -m 0755 /usr/local/lib/files-smb
   sudo install -m 0644 standalone/mount-info.mjs standalone/smb-drives.mjs standalone/smb-host.mjs /usr/local/lib/files-smb/
   sudo install -m 0644 standalone/systemd/files-smb.service standalone/systemd/files-smb.socket /etc/systemd/system/
   ```

2. If you changed the numeric `FILES_UID` or `FILES_GID` in `.env`, set the same values in the service unit. Set `SocketUser` in the socket unit to the same numeric UID. If the host's Node executable lives elsewhere, update `ExecStart` in the service unit. Enable both units.

   ```sh
   sudo systemctl daemon-reload
   sudo systemctl enable --now files-smb.socket files-smb.service
   ```

3. From the directory containing your `compose.yaml` and `.env`, start Files with the SMB overlay. Compose binds the host SMB mounts to `/smb` inside the container.

   ```sh
   docker compose -f compose.yaml -f deploy/compose.smb.yaml up -d --wait
   ```

   If you copied the overlay beside your Compose file, use `-f compose.smb.yaml` instead.

4. Sign in to Files and click **+** next to **Files** in the sidebar. Enter a drive name and a share root such as `smb://nas.local/Media`. Enter an SMB username and password, or leave the credentials blank for guest access. Click **Connect**. Files opens the share and adds it to the sidebar. Right-click the drive in the sidebar and choose **Rename mount** to change its name in the sidebar and folder breadcrumb or **Remove mount** to unmount the share.

Files connects to SMB3 shares over port 445. Use the configured HTTPS address when connecting from another machine. The host retains active mounts across Files and container restarts. After a host reboot, use **+** next to **Files** to reconnect. Files does not save share passwords.

When upgrading from an earlier SMB overlay, recreate the Files container with the updated overlay and image. The old `SMB Drives` directory in the host data folder can be removed if it is empty. Update any saved links to use `/smb/<drive>` as the share path.

Use the same Compose files when updating or restarting Files. For SMB mount errors, see `sudo journalctl -u files-smb.service` and the host kernel log.

## Show Samba shares on folders

On a Linux Samba host, Files can show a green **Shared** badge in the grid and list. The badge marks the folder configured as the share root. An enabled share can have its own access permissions, and the badge reflects configuration even when the Samba server is stopped.

The integration reads configured shares with `testparm` and enabled usershares with `net usershare info --long`. The Files user needs read access to the Samba configuration and any enabled usershare directory. Shares with per-user paths such as `%U` are skipped. Reload the folder view after changing the Samba configuration.

### Docker

Run the small inventory service on the Samba host so it can read the host's configuration, including its include files. A private Unix socket passes relative folder paths to the container. Use the same numeric user for the service as `FILES_UID` in `.env`.

1. On the Samba host, make sure `testparm`, `net`, and Node.js 24 are available. On Debian or Ubuntu, the commands are provided by `samba-common-bin`.
2. From the Files checkout, create `/etc/systemd/system/files-samba.service` with the following contents. Replace the user, absolute data directory, Node executable, and checkout path with the values on your host. The data directory must be the same host directory as the Files bind mount's `source` in `compose.yaml` or `FILES_DIRECTORY` in `.env`.

   ```ini
   [Unit]
   Description=Files Samba inventory
   After=local-fs.target

   [Service]
   User=YOUR_FILES_USER
   RuntimeDirectory=files-samba
   RuntimeDirectoryMode=0700
   Environment="FILES_DIRECTORY=/srv/files"
   Environment=FILES_SAMBA_SOCKET=/run/files-samba/shares.sock
   ExecStart=/usr/bin/node /absolute/path/to/file-browser/standalone/samba-host.mjs
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   ```

   Add `Environment="FILES_SAMBA_CONFIG=/absolute/path/to/smb.conf"` if your Samba installation uses a custom configuration file.

3. Start the inventory service and apply the Compose override from the Files checkout. If you installed Files into a separate directory, copy [deploy/compose.samba.yaml](deploy/compose.samba.yaml) beside your Compose file and use `-f compose.samba.yaml` there.

   ```sh
   sudo systemctl daemon-reload
   sudo systemctl enable --now files-samba.service
   docker compose -f compose.yaml -f deploy/compose.samba.yaml up -d --wait
   ```

If the badges are missing, check `sudo journalctl -u files-samba.service -n 50` and confirm the service and container use the same UID and point at the same data directory.

### Running Files directly on the host

Start the app with `FILES_SAMBA=1` and `FILES_DIRECTORY` set to the host data directory. Set `FILES_SAMBA_CONFIG` if Samba uses a custom configuration file.

## Troubleshooting

Run these commands from the directory containing `compose.yaml` and include any overlays you used to start Files.

```sh
docker compose config --quiet
docker compose ps
docker compose logs --tail=50 files
```

| Symptom | What to check |
| --- | --- |
| Address already in use | Set a free host port in `FILES_PUBLISH_PORT`, apply the settings, and open the new port in your browser. |
| Bind mount path does not exist | Create the configured `FILES_DIRECTORY` on the Docker host before starting Compose. |
| Permission denied | Check that `FILES_UID` and `FILES_GID` can read and write the data directory and its existing `.files-state`. |
| Setup code rejected | Use the most recent **Files setup code** in the container logs. Restarting before setup generates a new one. |
| “Open the configured Files address directly” | Open the configured IP address or HTTPS origin. Verify that your reverse proxy forwards the original `Host` header. |
| Pocket ID rejects the callback | Match the full callback URL, including `/v1/auth/oidc/callback`, to your configured Files HTTPS address. |

## Build from source

Clone the repository and create the data folder and `.env` from inside the checkout.

```sh
git clone https://github.com/jtenniswood/files.git
cd files
mkdir -p files-data
if [ ! -f .env ]; then
  (umask 077 && printf 'FILES_UID=%s\nFILES_GID=%s\n' "$(id -u)" "$(id -g)" > .env)
fi
docker build --file deploy/Dockerfile -t files:local .
FILES_IMAGE=files:local docker compose up -d --pull never --wait
```

Then follow [the password setup step](#2-set-your-password).

### Run directly with Node.js

From the checkout, use Node.js 26 and make sure `tar` is available.

```sh
npm install --global corepack@0.37.0
corepack pnpm install --frozen-lockfile
corepack pnpm build:files
corepack pnpm start:files
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). The local-only server prompts you to set a password without a setup code and uses `./files-data` by default. To choose a different folder, pass `FILES_DIRECTORY=/path/to/files` before the start command. The Node.js server reads its process environment. To run the test suite, use `corepack pnpm test --run`.

See [LICENSE](LICENSE) and [NOTICE](docs/NOTICE) for license and attribution details.
