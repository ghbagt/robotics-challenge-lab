import argparse
import os
import time

TOPIC = "/whu_training/rookie_twist"

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("role", choices=["listen", "talk"])
    args = parser.parse_args()
    if os.environ.get("ROS_LOCALHOST_ONLY") != "1" or os.environ.get("ROS_DOMAIN_ID") != "77":
        parser.error("Set ROS_LOCALHOST_ONLY=1 and ROS_DOMAIN_ID=77 first")
    import rclpy
    from geometry_msgs.msg import Twist

    rclpy.init(args=[])
    node = rclpy.create_node("rookie_" + args.role)
    try:
        if args.role == "listen":
            def show(msg):
                print(f"linear.x={msg.linear.x:.2f} angular.z={msg.angular.z:.2f}", flush=True)

            node.create_subscription(Twist, TOPIC, show, 10)
            rclpy.spin(node)
        else:
            publisher = node.create_publisher(Twist, TOPIC, 10)
            deadline = time.monotonic() + 8
            while publisher.get_subscription_count() == 0:
                if time.monotonic() >= deadline:
                    raise SystemExit("Start the listener in the same domain first")
                rclpy.spin_once(node, timeout_sec=0.1)
            message = Twist()
            message.angular.z = 0.18
            publisher.publish(message)
            rclpy.spin_once(node, timeout_sec=0.5)
            publisher.publish(Twist())
            rclpy.spin_once(node, timeout_sec=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        node.destroy_node()
        rclpy.try_shutdown()

if __name__ == "__main__":
    main()
