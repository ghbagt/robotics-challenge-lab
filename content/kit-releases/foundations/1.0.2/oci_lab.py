"""Build and inspect one-platform course OCI layouts without a daemon."""
import argparse
import gzip
from hashlib import sha256
import io
import json
from pathlib import Path
import re
import tarfile
import zlib

FIXTURES = Path(__file__).resolve().parent / "fixtures"
LAYOUT = {"imageLayoutVersion": "1.0.0"}
INDEX = "application/vnd.oci.image.index.v1+json"
MANIFEST = "application/vnd.oci.image.manifest.v1+json"
CONFIG = "application/vnd.oci.image.config.v1+json"
LAYER = "application/vnd.oci.image.layer.v1.tar+gzip"
REF_LABEL = "org.opencontainers.image.ref.name"
REFERENCE = "lesson-v1"
OBSERVATION = "observation.txt"
PLATFORM = "linux/amd64"
ARCHIVE_LIMIT = 128 * 1024
LAYER_LIMIT = 32 * 1024
TEXT_LIMIT = 512


def digest(data):
    return "sha256:" + sha256(data).hexdigest()


def json_bytes(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False) + "\n").encode()


def tar_bytes(files):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w", format=tarfile.USTAR_FORMAT) as archive:
        for name, content in files.items():
            member = tarfile.TarInfo(name)
            member.mode = 0o644
            member.size = len(content)
            archive.addfile(member, io.BytesIO(content))
    return buffer.getvalue()


def files_in_tar(data, limit):
    files = {}
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:") as archive:
        for member in archive:
            if len(files) == limit or member.name in files or not member.isfile():
                raise ValueError("The course archive must contain distinct regular files")
            with archive.extractfile(member) as content:
                files[member.name] = content.read()
    return files


def gzip_bytes(data):
    buffer = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", compresslevel=0, mtime=0, fileobj=buffer) as layer:
        layer.write(data)
    return buffer.getvalue()


def descriptor(media_type, data, **fields):
    return {"mediaType": media_type, "digest": digest(data), "size": len(data), **fields}


def assemble(layer_data, configuration):
    config_data = json_bytes(configuration)
    manifest_data = json_bytes({
        "schemaVersion": 2, "mediaType": MANIFEST,
        "config": descriptor(CONFIG, config_data), "layers": [descriptor(LAYER, layer_data)]
    })
    index = {
        "schemaVersion": 2, "mediaType": INDEX, "manifests": [
            descriptor(MANIFEST, manifest_data, platform={"os": "linux", "architecture": "amd64"},
                       annotations={REF_LABEL: REFERENCE})
        ]
    }
    return {
        "oci-layout": json_bytes(LAYOUT), "index.json": json_bytes(index),
        **{blob_path(digest(content)): content for content in (manifest_data, config_data, layer_data)}
    }


def observation_text(data):
    if not 1 <= len(data) <= TEXT_LIMIT or b"\0" in data:
        raise ValueError("The lesson expects a short UTF-8 observation file")
    return data.decode("utf-8")


def build(data):
    observation_text(data)
    uncompressed = tar_bytes({OBSERVATION: data})
    config = {
        "architecture": "amd64", "os": "linux",
        "rootfs": {"type": "layers", "diff_ids": [digest(uncompressed)]},
        "config": {"Labels": {"org.opencontainers.image.title": "Robot Course OCI data sample"}}
    }
    return tar_bytes(assemble(gzip_bytes(uncompressed), config))


def blob_path(identifier):
    if not isinstance(identifier, str) or not re.fullmatch(r"sha256:[0-9a-f]{64}", identifier):
        raise ValueError("A descriptor must contain a full SHA-256 digest")
    return "blobs/sha256/" + identifier.split(":", 1)[1]


def read_blob(files, entry, media_type, used):
    if not isinstance(entry, dict) or entry.get("mediaType") != media_type:
        raise ValueError("Descriptor media type does not match its role")
    identifier = entry.get("digest")
    path = blob_path(identifier)
    if path not in files:
        raise ValueError(f"Missing blob for {identifier}")
    content = files[path]
    if type(entry.get("size")) is not int or entry["size"] != len(content):
        raise ValueError(f"Descriptor size mismatch: {identifier}")
    if digest(content) != identifier:
        raise ValueError(f"Descriptor digest mismatch: {identifier}")
    used.add(path)
    return content


def one_descriptor(items):
    if not isinstance(items, list) or len(items) != 1 or not isinstance(items[0], dict):
        raise ValueError("Course inputs must contain exactly one manifest and one layer")
    return items[0]


def load_document(data, media_type):
    raw = json.loads(data)
    if (not isinstance(raw, dict) or type(raw.get("schemaVersion")) is not int or raw["schemaVersion"] != 2
            or raw.get("mediaType") != media_type):
        raise ValueError("Unexpected OCI document type or schemaVersion")
    return raw


def inspect(data, expected_platform=PLATFORM):
    if len(data) > ARCHIVE_LIMIT:
        raise ValueError("The course OCI archive exceeds the expected size")
    files = files_in_tar(data, 5)
    used = {"oci-layout", "index.json"}
    if json.loads(files["oci-layout"]) != LAYOUT:
        raise ValueError("Missing the expected OCI image layout version")
    index = load_document(files["index.json"], INDEX)
    image = one_descriptor(index.get("manifests"))
    platform = image.get("platform") or {}
    platform_name = f"{platform.get('os', '')}/{platform.get('architecture', '')}"
    if platform_name != expected_platform:
        raise ValueError(f"Archive platform is {platform_name}, expected {expected_platform}")
    reference = (image.get("annotations") or {}).get(REF_LABEL)
    if not isinstance(reference, str) or not reference:
        raise ValueError("Missing the human-readable OCI reference")

    manifest = load_document(read_blob(files, image, MANIFEST, used), MANIFEST)
    configuration = manifest.get("config")
    config = json.loads(read_blob(files, configuration, CONFIG, used))
    if (config.get("os"), config.get("architecture")) != (platform.get("os"), platform.get("architecture")):
        raise ValueError("Image index and configuration target different platforms")
    layer = one_descriptor(manifest.get("layers"))
    layer_bytes = read_blob(files, layer, LAYER, used)
    if files.keys() != used:
        raise ValueError("An archive entry is outside the expected descriptor chain")
    with gzip.GzipFile(fileobj=io.BytesIO(layer_bytes), mode="rb") as compressed:
        raw = compressed.read(LAYER_LIMIT + 1)
    if len(raw) > LAYER_LIMIT:
        raise ValueError("The uncompressed layer is larger than the course limit")
    diff_id = digest(raw)
    if config.get("rootfs") != {"type": "layers", "diff_ids": [diff_id]}:
        raise ValueError("Uncompressed layer DiffID does not match image configuration")
    contents = files_in_tar(raw, 1)
    if contents.keys() != {OBSERVATION}:
        raise ValueError("Expected one observation.txt member")
    return {
        "scope": "offline_oci_layout", "reference": reference, "platform": platform_name,
        "archive_sha256": digest(data), "manifest_digest": image["digest"],
        "config_digest": configuration["digest"], "layer_blob_digest": layer["digest"],
        "layer_diff_id": diff_id, "observation_sha256": digest(contents[OBSERVATION]),
        "observation": observation_text(contents[OBSERVATION]),
    }


def read_limited(path, maximum):
    with path.open("rb") as file:
        data = file.read(maximum + 1)
    if len(data) > maximum:
        raise ValueError("Choose a course-sized input file")
    return data


def compare(left, right):
    samples = [inspect(read_limited(path, ARCHIVE_LIMIT)) for path in (left, right)]
    keys = ("manifest_digest", "config_digest", "layer_blob_digest", "layer_diff_id", "observation_sha256")
    return {
        "scope": "offline_oci_layout",
        "same_reference": samples[0]["reference"] == samples[1]["reference"],
        "same_platform": samples[0]["platform"] == samples[1]["platform"],
        "changed": [key for key in keys if samples[0][key] != samples[1][key]],
        "samples": samples
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    build_action = actions.add_parser("build")
    build_action.add_argument("source", type=Path)
    build_action.add_argument("target", type=Path)
    read_action = actions.add_parser("inspect")
    read_action.add_argument("archive", type=Path)
    read_action.add_argument("--platform", default=PLATFORM)
    compare_action = actions.add_parser("compare")
    compare_action.add_argument("baseline", type=Path, nargs="?", default=FIXTURES / "baseline.oci.tar")
    compare_action.add_argument("variant", type=Path, nargs="?", default=FIXTURES / "variant.oci.tar")
    args = parser.parse_args()
    try:
        if args.action == "build":
            data = build(read_limited(args.source, TEXT_LIMIT))
            with args.target.open("xb") as target:
                target.write(data)
            result = inspect(data)
        elif args.action == "inspect":
            result = inspect(read_limited(args.archive, ARCHIVE_LIMIT), args.platform)
        else:
            result = compare(args.baseline, args.variant)
        print(json.dumps(result, ensure_ascii=True, indent=2))
    except (AttributeError, EOFError, KeyError, OSError, TypeError, ValueError, tarfile.TarError, zlib.error) as error:
        parser.exit(2, f"OCI exercise failed: {error}\n")


if __name__ == "__main__":
    main()
