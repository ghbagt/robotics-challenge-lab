"""Record Twist samples from the isolated Noetic course topic as JSON Lines."""
import argparse
import json
import os
import sys
import time

from ros_course import LISTENER, TOPIC, require_course_environment


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.parse_args()
    try:
        require_course_environment(os.environ)
        import rospy
        from geometry_msgs.msg import Twist
    except (ImportError, ValueError) as error:
        parser.exit(2, f"Course ROS check failed: {error}\n")

    started = time.monotonic()

    def observe(message):
        print(json.dumps({"scope": "course_loopback", "topic": TOPIC, "elapsed_s": round(time.monotonic() - started, 4),
                          "linear_x": message.linear.x, "angular_z": message.angular.z}), flush=True)

    rospy.init_node(LISTENER)
    listener = rospy.Subscriber(TOPIC, Twist, observe, queue_size=32)
    print(f"Listening on {TOPIC}. Start terminal C and use Ctrl+C when finished.", file=sys.stderr)
    try:
        rospy.spin()
    finally:
        listener.unregister()


if __name__ == "__main__":
    main()
