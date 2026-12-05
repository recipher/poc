// The deployed stage's private network (ADR 0011), which Worker, Account and
// Home join to reach their Aurora clusters. The Shell, Access and Service stay
// out. None under `sst dev`, where the databases are local.

function declare() {
  // `nat: "ec2"`: one fck-nat `t4g.nano` per AZ, about $14 a month against
  // about $80 for managed NAT gateways. It gives the Apps' servers their route
  // to Auth0. `bastion` reuses the NAT instance, for `sst tunnel`.
  const vpc = new sst.aws.Vpc("Vpc", { nat: "ec2", bastion: true });

  // The sign-out record's DynamoDB traffic stays off the NAT, at no charge.
  new aws.ec2.VpcEndpoint("VpcDynamoEndpoint", {
    vpcId: vpc.id,
    serviceName: $interpolate`com.amazonaws.${aws.getRegionOutput().region}.dynamodb`,
    vpcEndpointType: "Gateway",
    routeTableIds: vpc.nodes.privateRouteTables.apply((tables) =>
      tables.map((table) => table.id),
    ),
  });

  return vpc;
}

/** The stage's VPC, or `undefined` under `sst dev`. */
export const vpc = $dev ? undefined : declare();
