"""在回环练习环境观察前向速度和偏航角速度。"""
import rospy
from geometry_msgs.msg import Twist


def report_twist(twist):
    forward, yaw = twist.linear.x, twist.angular.z
    print(f"vx={forward:+.2f} m/s   wz={yaw:+.2f} rad/s", flush=True)


def main():
    rospy.init_node("minipi_velocity_monitor", anonymous=True)
    rospy.Subscriber("/minipi_lab/cmd_vel", Twist, report_twist, queue_size=10)
    rospy.spin()


if __name__ == "__main__":
    main()
