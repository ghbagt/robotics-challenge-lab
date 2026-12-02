"""A minimal first program with an explicit input and expected console output."""
import argparse


def main():
    parser = argparse.ArgumentParser(description="Print the name of your robot team")
    parser.add_argument("name", nargs="?", default="robot lab")
    args = parser.parse_args()
    print(f"hello, {args.name}")


if __name__ == "__main__":
    main()
