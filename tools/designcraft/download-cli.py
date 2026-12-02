#!/usr/bin/env python3
"""Install the native CLI from the same pinned DesignCraft source as the browser bundle."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

REPOSITORY = 'https://github.com/storytold/designcraft'
REVISION = '31e26977dfc5d2bc3e35380386a37ff9727662bf'
FONTS_REVISION = 'b076417b5880bd4154bd22f00695b1d28c6bea83'


def checkout(repository, revision, directory):
    subprocess.run(['git', 'init', '-q', str(directory)], check=True)
    subprocess.run(['git', 'fetch', '-q', '--depth=1', repository, revision], cwd=directory, check=True)
    subprocess.run(['git', 'checkout', '-q', '--detach', revision], cwd=directory, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    cargo = shutil.which('cargo')
    if not cargo:
        parser.exit(1, 'Building the DesignCraft CLI requires Rust and Cargo (1.95 or newer).\\n')
    destination = args.output.resolve()
    with tempfile.TemporaryDirectory(prefix='ote-designcraft-cli-') as directory:
        source, fonts = Path(directory) / 'source', Path(directory) / 'fonts'
        checkout(REPOSITORY, REVISION, source)
        checkout('https://github.com/storytold/craft-fonts', FONTS_REVISION, fonts)
        subprocess.run(
            [cargo, 'install', '--path', str(source / 'apps' / 'designcraft-cli'),
             '--locked', '--root', str(destination)],
            env={**os.environ, 'DESIGNCRAFT_BUILD_SHA': REVISION,
                 'CRAFT_FONTS_DIR': str(fonts), 'CRAFT_FONTS_REQUIRED': '1'}, check=True,
        )
        notices = destination / 'share' / 'licenses' / 'designcraft-cli'
        notices.mkdir(parents=True, exist_ok=True)
        for name in ('NOTICE', 'LICENSE-MIT', 'LICENSE-APACHE'):
            shutil.copyfile(source / name, notices / name)
        for licence in (source / 'assets' / 'fonts').glob('OFL-*.txt'):
            shutil.copyfile(licence, notices / licence.name)
        for licence in (fonts / 'fonts').glob('*/OFL.txt'):
            shutil.copyfile(licence, notices / f'OFL-{licence.parent.name}.txt')
    print(destination / 'bin' / ('designcraft-cli.exe' if os.name == 'nt' else 'designcraft-cli'))


if __name__ == '__main__':
    main()
