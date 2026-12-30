# Files

Files is a self-hosted web app for managing a folder on your Docker host. You can browse, upload, download, preview, edit, move, copy, star, and permanently delete files.

## Install with Docker

You need Docker with the Compose plugin and `curl` on a Linux, macOS, or Windows (WSL2) host. The image supports Linux `amd64` and `arm64` containers. Run the commands below in a terminal as the regular user who owns the data folder. On Windows, run them inside your WSL distribution.

```sh
mkdir -p file-browser/files-data
cd file-browser
curl -fsSLO https://raw.githubusercontent.com/jtenniswood/files/main/compose.yaml
test -f .env || printf 'FILES_UID=%s\nFILES_GID=%s\n' "$(id -u)" "$(id -g)" > .env
docker compose up -d --wait
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080) on the Docker host. Run `docker compose logs files` and look for **Files setup code**. Enter the code to set the password for the default account. Files shows the `files-data` folder as **DATA**. Files you put there on the host appear in the app, and files you upload or edit in the app are saved there.

The Compose file pulls `ghcr.io/jtenniswood/files:latest` from GitHub Container Registry. [View available image tags](https://github.com/jtenniswood/files/pkgs/container/files).

## Set the Files root in Compose

By default, Files opens at `/DATA` and shows the contents of `./files-data` beside `compose.yaml`. To use another folder or an existing drive mount, edit the `files` service in `compose.yaml`.

1. Set the existing bind mount's `source` to the folder on the Docker host. The folder must already exist, and the user identified by `FILES_UID` and `FILES_GID` needs read and write access.
2. Set `FILES_ROOT` under `environment` to the top-level path you want users to see. Leave it at `/DATA` if you only want to change the host folder. Use a single path segment such as `/Storage`. Files reserves `/mnt` and `/smb` for drives.

For example, update these entries and keep the rest of the service settings. The bind mount's `target` stays at `/data` inside the container.

```yaml
services:
  files:
    environment:
      FILES_ROOT: /Storage
    volumes:
      - type: bind
        source: /srv/files
        target: /data
        bind:
          create_host_path: false
```

From the directory containing `compose.yaml`, apply the change.

```sh
docker compose config --quiet
docker compose up -d --wait
```

If you started Files with a Compose overlay, include the same `-f` arguments when you apply the change. Reload Files. A folder at `/srv/files/Documents` on the host now appears at `/Storage/Documents` in Files.

You can also use `.env` beside the supplied `compose.yaml` by keeping the original variable references in the Compose file and adding these values to `.env`.

```dotenv
FILES_DIRECTORY=/srv/files
FILES_ROOT=/Storage
```

Files stores the account and starred items in `.files-state` inside the host folder. Changing only `FILES_ROOT` preserves both. Update saved browser links that use the old path. Changing the host folder switches which files and account settings Files uses.

If the container fails to start, run `docker compose logs files` and check the source directory and its permissions.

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

Under the default configuration, **Mount points** shows **DATA**. To show another mount in the sidebar, add it under `/data` in Compose and list its container path in `FILES_MOUNT_POINTS`. For example, for a mount at `/data/Archive`, set `FILES_MOUNT_POINTS='["/data/Archive"]'` in `.env`. Ordinary folders and mounts inherited from the host remain browsable inside the Files root.

## Show host folders as drives

Uncomment the optional `/mnt` bind mount under `volumes` in `compose.yaml`, then run `docker compose up -d --wait`. If you manage your own Docker configuration, add `-v /mnt:/mnt`. Keep the Files root directory separate from the folders you expose here.

Each readable folder directly inside `/mnt` appears as a drive. For example, `/mnt/Photos` appears as **Photos**, and `/mnt/Photos/2026` stays inside it. Files skips loose files and symbolic links. You don't need to list these drives in `FILES_MOUNT_POINTS`. Reload Files after adding or removing folders. The container user can edit drive contents wherever host permissions allow.

Right-click **DATA** or another local drive and choose **Rename mount** to change its name in the sidebar and folder breadcrumb in this browser. The drive's path stays the same. Clear the name and choose **Rename** to restore the default.

For a pinned folder, right-click its sidebar entry and choose **Rename in sidebar**. Files saves the label in this browser and still opens the original folder. Clear the label and choose **Rename** to restore the folder name.

Right-click a drive and choose **Hide from sidebar**. To restore a drive, open **Settings → Preferences → Hidden drives** and choose **Show in sidebar** beside its path. Hiding a drive only changes this browser's sidebar. The drive stays connected and accessible by path.

## Connect from another device

Set `FILES_BIND_ADDRESS` in `.env` to the Docker host’s local network IP address, for example `192.168.1.50`. Run `docker compose up -d --wait`, then open `http://192.168.1.50:8080` from another device on the same network. Use your own IP address and the port you configured. Direct HTTP does not encrypt passwords or files in transit, so use it on a trusted network.

If you choose to use an HTTPS reverse proxy, set `FILES_PUBLIC_ORIGIN` to its HTTPS address and preserve the original `Host` header. Set the proxy’s upload size limit and timeouts for the files you expect.

First-time password setup in Docker requires the setup code from `docker compose logs files`, including when the published port is local-only. Files generates a new code if you restart before finishing setup.

## Secure access to Files

Sign in with the account password. Open **Settings → Security** to change it or enable two-factor sign-in with a compatible authenticator app. Save the recovery codes so you can sign in if you lose access to your authenticator. Each code works once.

If you’re upgrading from a version with multiple accounts, Files keeps the first administrator’s password and two-factor settings. Access through additional accounts ends on upgrade. Files and starred items remain in place.

### Sign in with Pocket ID

Files can delegate sign-in to an OpenID Connect provider such as Pocket ID. Put Files behind an HTTPS reverse proxy that preserves the original `Host` header. The Files server must be able to reach the HTTPS endpoints in Pocket ID’s discovery document.

1. In Pocket ID, open **Administration → Clients** and create a **Confidential** client. Register `https://files.example.com/v1/auth/oidc/callback` as its callback URL using your Files domain.
2. In the client’s **Access** settings, allow only the groups that should manage this instance. Everyone allowed to sign in has full access to the same Files workspace, including its connected drives.
3. Add these values to the `.env` beside `compose.yaml`. Use Pocket ID’s **Issuer** value and the credentials from the client you created.

   ```dotenv
   FILES_AUTH_MODE=oidc
   FILES_PUBLIC_ORIGIN=https://files.example.com
   FILES_OIDC_ISSUER=https://id.example.com
   FILES_OIDC_CLIENT_ID=your-client-id
   FILES_OIDC_CLIENT_SECRET=your-client-secret
   ```

4. Run `docker compose up -d --wait`, open the HTTPS Files address, and choose **Continue with SSO**.

To return to local sign-in, set `FILES_AUTH_MODE=password` and run `docker compose up -d --wait`. Files uses the existing password and two-factor settings, or prompts for first-time setup. You can leave the Pocket ID settings in `.env` for the next time you switch. Signing out of Files ends the Files session. Your Pocket ID session stays active.

[Pocket ID client setup guide](https://pocket-id.org/docs/setup/connect-an-app)

## Update, stop, or back up

Use the current `compose.yaml` with your existing data folder and `.env` settings. If you use a reverse proxy, make sure `FILES_PUBLIC_ORIGIN` is set to its HTTPS address. Run these commands from the directory containing `compose.yaml` and `.env`.

```sh
docker compose pull
docker compose up -d --wait
```

Run `docker compose down` to stop and remove the container. Your files stay in the host folder. Include its hidden `.files-state` directory in private backups to keep account settings and starred items. Run one container per data folder.

After an upgrade, any files still in the former Trash remain in the hidden `.files-state` directory on the host. In each entry folder, `entry.json` records the original path and `data` holds the file or folder. You can copy the contents back from the host.

## Connect SMB drives

Enable SMB drives on a Linux Docker Engine host with kernel 5.10 or newer, systemd, Node.js 24, and the `cifs-utils` package. The host mounts shares and passes them into Files over a bind mount. [Docker mount propagation](https://docs.docker.com/engine/storage/bind-mounts/#configure-bind-propagation)

1. From the Files checkout, install the host service and socket. These files should remain writable only by root.

   ```sh
   sudo install -d -m 0755 /usr/local/lib/files-smb
   sudo install -m 0644 standalone/{mount-info,smb-drives,smb-host}.mjs /usr/local/lib/files-smb/
   sudo install -m 0644 standalone/systemd/files-smb.{service,socket} /etc/systemd/system/
   ```

2. If you changed the numeric `FILES_UID` or `FILES_GID` in `.env`, set the same values in the service unit. Set `SocketUser` in the socket unit to the same numeric UID. If the host's Node executable lives elsewhere, update `ExecStart` in the service unit. Enable both units.

   ```sh
   sudo systemctl daemon-reload
   sudo systemctl enable --now files-smb.socket files-smb.service
   ```

3. Start Files using the SMB overlay. Compose binds the host SMB mounts to `/smb` inside the container.

   ```sh
   docker compose -f compose.yaml -f compose.smb.yaml up -d --wait
   ```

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

3. Start the inventory service and apply the Compose override.

   ```sh
   sudo systemctl daemon-reload
   sudo systemctl enable --now files-samba.service
   docker compose -f compose.yaml -f compose.samba.yaml up -d --wait
   ```

If the badges are missing, check `sudo journalctl -u files-samba.service -n 50` and confirm the service and container use the same UID and point at the same data directory.

### Running Files directly on the host

Start the app with `FILES_SAMBA=1` and `FILES_DIRECTORY` set to the host data directory. Set `FILES_SAMBA_CONFIG` if Samba uses a custom configuration file.

## Build from source

Clone this repository and follow the folder and `.env` setup above from inside the checkout. The checkout already contains `compose.yaml`. Then run these commands.

```sh
docker build -t files:local .
FILES_IMAGE=files:local docker compose up -d --pull never --wait
```

For development outside Docker, use Node.js 26 and `tar`. Install Corepack with `npm install --global corepack@0.37.0`, then run `corepack pnpm install --frozen-lockfile`, `corepack pnpm build:files`, and `corepack pnpm start:files`. For the local test suite, run `corepack pnpm exec vitest run`.

See [LICENSE](LICENSE) and [NOTICE](NOTICE) for license and attribution details.
