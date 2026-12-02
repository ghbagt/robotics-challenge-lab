"""Run the offline teaching comparison for the Docker lesson."""
import argparse
import json

from oci_lab import FIXTURES, compare


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("lesson", choices=("docker",))
    parser.parse_args()
    result = compare(FIXTURES / "baseline.oci.tar", FIXTURES / "variant.oci.tar")
    print(json.dumps(result, ensure_ascii=True, indent=2))


if __name__ == "__main__":
    main()
