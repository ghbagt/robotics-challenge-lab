"""Preview or send a short Twist sequence to the isolated course listener."""
import argparse
import json
import os
import time

from ros_course import TOPIC, require_course_environment, require_course_subscriber


PERIOD_S = 0.1
MOTION_FRAMES = 8
ZERO_FRAMES = 10


def plan(motion):
    if motion == "forward":
        velocity = (0.05, 0.0)
    elif motion == "turn":
        velocity = (0.0, 0.12)
    else:
        raise ValueError("Choose forward or turn")
    return [velocity] * MOTION_FRAMES, [(0.0, 0.0)] * ZERO_FRAMES


def play(steps, send, pause=time.sleep):
    movement, zero = steps
    interrupted = False
    try:
        for linear_x, angular_z in movement:
            send(linear_x, angular_z)
            pause(PERIOD_S)
    except KeyboardInterrupt:
        interrupted = True
    finally:
        for linear_x, angular_z in zero:
            send(linear_x, angular_z)
            pause(PERIOD_S)
    return interrupted


def run_local(steps):
    require_course_environment(os.environ)
    import rosgraph
    import rospy
    from geometry_msgs.msg import Twist

    try:
        require_course_subscriber(rosgraph.Master("/minipi_course_preflight"))
        rospy.init_node("minipi_course_publisher", anonymous=True, disable_signals=True)
    except (rosgraph.MasterException, rospy.ROSException) as error:
        raise RuntimeError("The local teaching Master or subscriber is unavailable") from error
    publisher = rospy.Publisher(TOPIC, Twist, queue_size=1)

    def send(linear_x, angular_z):
        message = Twist()
        message.linear.x = linear_x
        message.angular.z = angular_z
        publisher.publish(message)

    try:
        deadline = time.monotonic() + 5.0
        while publisher.get_num_connections() != 1:
            if time.monotonic() >= deadline:
                raise RuntimeError("No single subscriber connection after five seconds. Check terminal B and ROS_MASTER_URI")
            time.sleep(0.05)
        return play(steps, send)
    finally:
        rospy.signal_shutdown("course exercise complete")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--motion", choices=["forward", "turn"], default="forward")
    parser.add_argument("--run-local", action="store_true", help="use the isolated Noetic Master and course topic")
    args = parser.parse_args()
    steps = plan(args.motion)
    motion, stop = steps
    preview = {"mode": "offline_preview", "topic": TOPIC, "period_s": PERIOD_S,
               "movement": {"linear_x": motion[0][0], "angular_z": motion[0][1], "frames": len(motion)},
               "stop": {"linear_x": stop[0][0], "angular_z": stop[0][1], "frames": len(stop)}}
    if not args.run_local:
        print(json.dumps(preview, indent=2))
        return
    try:
        interrupted = run_local(steps)
    except (ImportError, OSError, RuntimeError, ValueError) as error:
        parser.exit(2, f"Course ROS check failed: {error}\n")
    print("Interrupted. A zero request was sent to the course listener." if interrupted else
          "Sequence sent to the course topic. Check the subscriber log for the final zero.")


if __name__ == "__main__":
    main()
