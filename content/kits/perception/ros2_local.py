"""ROS 2 round-trip demo for a course's local-only environment."""
import os


def main():
    if os.environ.get("ROS_LOCALHOST_ONLY") != "1" or os.environ.get("ROS_DOMAIN_ID") != "77":
        raise SystemExit("Set ROS_LOCALHOST_ONLY=1 and ROS_DOMAIN_ID=77 for the isolated exercise")
    import rclpy
    from geometry_msgs.msg import Twist

    rclpy.init()
    node = rclpy.create_node("isolated_twist_lab")
    state = {"received": False}

    def inspect(message):
        print("linear.x =", message.linear.x, "angular.z =", message.angular.z, flush=True)
        state["received"] = True

    subscription = node.create_subscription(Twist, "/course_demo/twist", inspect, 10)
    publisher = node.create_publisher(Twist, "/course_demo/twist", 10)
    message = Twist()
    message.linear.x = 0.03
    message.angular.z = 0.08
    try:
        for _ in range(20):
            publisher.publish(message)
            rclpy.spin_once(node, timeout_sec=0.2)
            if state["received"]:
                break
        if not state["received"]:
            raise RuntimeError("simulation message was not received")
        publisher.publish(Twist())
        rclpy.spin_once(node, timeout_sec=0.2)
    finally:
        node.destroy_subscription(subscription)
        node.destroy_node()
        rclpy.shutdown()


if __name__ == "__main__":
    main()
