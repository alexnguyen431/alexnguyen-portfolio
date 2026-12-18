# Alex Nguyen — Portfolio

Static portfolio site. Hosted on [GitHub Pages](https://pages.github.com).

## Local

Open `index.html` in a browser or use a simple local server (e.g. `npx serve .`).

## Deploy (GitHub Pages)

1. Push this repo to GitHub.
2. **Settings** → **Pages** → **Source**: Deploy from branch.
3. Branch: `main` (or `master`) → folder: **/ (root)** → Save.
4. Site will be at `https://<username>.github.io/<repo-name>/` (or custom domain if set).

## Custom domain (alexnguyen.online)

In repo **Settings** → **Pages** → **Custom domain**: enter `alexnguyen.online`, then add the DNS records GitHub shows (usually a CNAME or A records at your domain registrar).

## Private Selected Work

The six Selected Work templates marked `data-protected` expose their introductions, facts and section labels. Their remaining HTML and dedicated media live in authenticated encrypted bundles under `assets/work/`. Card previews and side projects remain public. Serve the site on localhost or HTTPS for Web Crypto and bundle requests. Reloading clears the in-memory key.

To edit the private studies, use Node 20+ and run the following from the repository root in zsh. Keep the extracted directory outside the repo and outside any web server root. GitHub Pages publishes the repository contents, including tools.

```zsh
workdir=$(mktemp -d)
read -rs 'study_password?Current portfolio password: '
printf '%s' "$study_password" | node tools/studies.mjs unpack "$workdir"
unset study_password
open "$workdir"
```

Edit the HTML files in that directory. Dedicated media paths in the HTML use `assets/case-studies/filename.ext` and resolve to files under `$workdir/media/`. CSS-only media are listed in the packer. Keep filenames unique across studies.

To rebuild or change the password, use the same shell and extracted folder. Enter the desired password when prompted. Use a long unique passphrase since downloaded bundles can be tested offline.

```zsh
read -rs 'study_password?Portfolio password for this build: '
printf '%s' "$study_password" | node tools/studies.mjs pack "$workdir"
unset study_password
```

Release the updated index and all six bundles together. Test access before removing the temporary working directory. Changing passwords does not revoke downloaded copies or erase previous releases.

## Night sky

The north-up lunar disc in `assets/hero-moon.jpg` is an orthographic projection of the [NASA Scientific Visualization Studio CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/) LROC color map (Ernie Wright, NASA/GSFC, Arizona State University). The dark-mode sky always displays the full disc.

To regenerate the disc from NASA’s `lroc_color_2k.jpg`:

```sh
ffmpeg -i lroc_color_2k.jpg -vf 'v360=input=e:output=og:h_fov=180:v_fov=180:w=640:h=640:interp=lanczos,scale=320:320:flags=lanczos' -q:v 2 -frames:v 1 assets/hero-moon.jpg
```
